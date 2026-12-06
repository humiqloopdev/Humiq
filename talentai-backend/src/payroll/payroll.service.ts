import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PayrollEntry, PayrollStatus } from '@prisma/client';
import { PrismaService } from '../common/prisma/prisma.service';
import { PaymentProviderService } from './payment-provider.service';
import { CreatePayrollEntryDto } from './dto/create-payroll-entry.dto';
import { ResolveDisputeDto } from './dto/resolve-dispute.dto';

// Implements the three payroll flows from TalentAI-Flow-Diagram.pdf (Candidate
// getting paid / Employer running payroll / Admin platform-wide oversight) on
// top of a single PayrollEntry state machine:
//   PENDING -> (approved -> capture) -> PROCESSING -> (transfer) -> PAID
//                                    \-> FAILED -> BillingDispute (FLAGGED)
@Injectable()
export class PayrollService {
  constructor(
    private prisma: PrismaService,
    private config: ConfigService,
    private paymentProvider: PaymentProviderService,
  ) {}

  // "Contractor logs hours against an active role" -> "Payroll row created,
  // Gross = Hours x Rate, Status: Pending"
  async createEntry(employerUserId: string, dto: CreatePayrollEntryDto) {
    const employer = await this.prisma.employerProfile.findUnique({ where: { userId: employerUserId } });
    if (!employer) throw new NotFoundException('Employer profile not found');

    const gross = dto.hours * dto.rate;
    return this.prisma.payrollEntry.create({
      data: {
        employerId: employer.id,
        candidateId: dto.candidateId,
        jobId: dto.jobId,
        hours: dto.hours,
        rate: dto.rate,
        gross,
        net: gross, // recomputed once the platform fee is withheld at capture time
        status: PayrollStatus.PENDING,
      },
    });
  }

  // "Employer reviews Payroll Breakdown table" -> click 'Approve'
  async approve(employerUserId: string, entryId: string) {
    const entry = await this.entryOwnedByEmployer(employerUserId, entryId);
    return this.attemptCapture(entry);
  }

  // click 'Pay All Pending'
  async payAllPending(employerUserId: string) {
    const employer = await this.prisma.employerProfile.findUnique({ where: { userId: employerUserId } });
    if (!employer) throw new NotFoundException('Employer profile not found');

    const pending = await this.prisma.payrollEntry.findMany({
      where: { employerId: employer.id, status: PayrollStatus.PENDING },
    });
    return Promise.all(pending.map((entry) => this.attemptCapture(entry)));
  }

  // Core CAPTURE -> fee withheld -> TRANSFER -> PAID chain, shared by the
  // employer "Approve" action and the admin batch run below.
  private async attemptCapture(entry: PayrollEntry) {
    await this.prisma.payrollEntry.update({ where: { id: entry.id }, data: { approvedAt: new Date() } });

    const card = await this.prisma.paymentCard.findFirst({
      where: { employerId: entry.employerId, isDefault: true },
    });
    const captureResult = await this.paymentProvider.capture(card?.id ?? 'no-card-on-file', entry.gross);

    if (!captureResult.success) {
      const failed = await this.prisma.payrollEntry.update({
        where: { id: entry.id },
        data: { status: PayrollStatus.FAILED },
      });
      await this.prisma.billingDispute.create({
        data: {
          payrollEntryId: entry.id,
          employerId: entry.employerId,
          status: 'FLAGGED',
          reason: captureResult.failureReason || 'Charge failed',
        },
      });
      return failed;
    }

    const feePct = entry.platformFeePct ?? this.config.get<number>('payroll.platformFeePercent')!;
    const net = entry.gross - entry.gross * (feePct / 100);

    await this.prisma.payrollEntry.update({
      where: { id: entry.id },
      data: { status: PayrollStatus.PROCESSING, net, chargeId: captureResult.chargeId },
    });

    const payoutMethod = await this.prisma.paymentMethod.findFirst({
      where: { candidateId: entry.candidateId, isDefault: true },
    });
    const transferResult = await this.paymentProvider.transfer(payoutMethod?.id ?? 'no-payout-method', net);

    if (!transferResult.success) {
      // Funds captured but not yet transferred - stays PROCESSING for retry
      // (matches diagram: "Status: Processing, funds in transit, 1-3 business days").
      return this.prisma.payrollEntry.findUniqueOrThrow({ where: { id: entry.id } });
    }

    const invoiceNumber = await this.nextInvoiceNumber();
    return this.prisma.payrollEntry.update({
      where: { id: entry.id },
      data: { status: PayrollStatus.PAID, transferId: transferResult.transferId, invoiceNumber },
    });
  }

  private async nextInvoiceNumber() {
    const year = new Date().getFullYear();
    const count = await this.prisma.payrollEntry.count({ where: { status: PayrollStatus.PAID } });
    return `INV-${year}-${String(count + 1).padStart(3, '0')}`;
  }

  private async entryOwnedByEmployer(employerUserId: string, entryId: string) {
    const employer = await this.prisma.employerProfile.findUnique({ where: { userId: employerUserId } });
    if (!employer) throw new NotFoundException('Employer profile not found');

    const entry = await this.prisma.payrollEntry.findUnique({ where: { id: entryId } });
    if (!entry || entry.employerId !== employer.id) throw new ForbiddenException('Not your payroll entry');
    return entry;
  }

  async employerBreakdown(employerUserId: string) {
    const employer = await this.prisma.employerProfile.findUnique({ where: { userId: employerUserId } });
    if (!employer) throw new NotFoundException('Employer profile not found');
    return this.prisma.payrollEntry.findMany({
      where: { employerId: employer.id },
      include: { candidate: { include: { user: { select: { fullName: true } } } } },
      orderBy: { createdAt: 'desc' },
    });
  }

  // Candidate self-service: payout history, export CSV/invoice
  async candidatePayroll(candidateUserId: string) {
    const candidate = await this.prisma.candidateProfile.findUnique({ where: { userId: candidateUserId } });
    if (!candidate) throw new NotFoundException('Candidate profile not found');
    return this.prisma.payrollEntry.findMany({
      where: { candidateId: candidate.id },
      orderBy: { createdAt: 'desc' },
    });
  }

  // ---- Admin: Platform-Wide Oversight ----

  // "Marked Paid - Monthly GMV & Pending Payouts updated" - a platform-wide
  // view of every payroll entry, for the Admin "Payroll" sidebar screen.
  async allEntries() {
    return this.prisma.payrollEntry.findMany({
      include: { candidate: true, employer: true },
      orderBy: { createdAt: 'desc' },
    });
  }

  // "Admin clicks 'Process Payroll Run' -> Batch job aggregates every
  // approved, uncharged row -> CAPTURE -> ... -> TRANSFER"
  async runPlatformPayrollBatch() {
    const uncharged = await this.prisma.payrollEntry.findMany({
      where: { status: PayrollStatus.PENDING, approvedAt: { not: null } },
    });
    return Promise.all(uncharged.map((entry) => this.attemptCapture(entry)));
  }

  async listDisputes() {
    return this.prisma.billingDispute.findMany({
      include: { payrollEntry: true, employer: true },
      orderBy: { createdAt: 'desc' },
    });
  }

  // "Admin reviews dispute, calls resolveDispute(id, resolution)"
  async resolveDispute(adminUserId: string, disputeId: string, dto: ResolveDisputeDto) {
    const dispute = await this.prisma.billingDispute.findUnique({ where: { id: disputeId } });
    if (!dispute) throw new NotFoundException('Dispute not found');

    const updated = await this.prisma.billingDispute.update({
      where: { id: disputeId },
      data: {
        status: dto.resolution,
        resolution: dto.notes,
        resolvedById: adminUserId,
        resolvedAt: new Date(),
      },
    });

    if (dto.resolution === 'REATTEMPTED') {
      const entry = await this.prisma.payrollEntry.findUnique({ where: { id: dispute.payrollEntryId } });
      if (entry) await this.attemptCapture(entry);
    }

    return updated;
  }
}
