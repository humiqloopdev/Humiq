import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { OnboardingDocCategory, OnboardingEmailStatus, OnboardingStatus, Prisma } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { promises as fs } from 'node:fs';
import { join, resolve, sep } from 'node:path';
import { PrismaService } from '../common/prisma/prisma.service';
import { MailService } from '../common/mail/mail.service';
import { decryptSecret, encryptSecret } from '../llm/secret-box';
import { inviteEmail } from './onboarding.emails';
import { FieldErrors, PHONE, SECTIONS, Section, hashToken, isoDay, newToken, settings } from './onboarding.util';

const FULL = {
  personal: true,
  joining: true,
  familyMembers: { orderBy: { position: 'asc' } },
  addresses: true,
  experiences: { orderBy: { position: 'asc' } },
  documents: { orderBy: [{ category: 'asc' }, { slot: 'asc' }] },
} satisfies Prisma.EmployeeOnboardingInclude;
export type FullOnboarding = Prisma.EmployeeOnboardingGetPayload<{ include: typeof FULL }>;

const day = (d: Date | null | undefined) => (d ? isoDay(d) : null);

@Injectable()
export class OnboardingCore {
  private readonly logger = new Logger('Onboarding');

  constructor(
    readonly prisma: PrismaService,
    private readonly mail: MailService,
    private readonly config: ConfigService,
  ) {}

  /* ── basics ── */
  private get secret() {
    return this.config.get<string>('auth.secret') ?? 'dev-secret';
  }
  encrypt = (v: string | null | undefined) => (v ? encryptSecret(v, this.secret) : null);
  decrypt = (v: string | null | undefined) => (v ? decryptSecret(v, this.secret) : null);
  link = (raw: string) => `${this.config.get<string>('frontendUrl')}/employee-onboarding/${raw}`;

  async load(id: string): Promise<FullOnboarding> {
    const o = await this.prisma.employeeOnboarding.findUnique({ where: { id }, include: FULL });
    if (!o) throw new NotFoundException('Onboarding not found');
    return o;
  }

  log(onboardingId: string, actorType: 'HR' | 'CANDIDATE' | 'SYSTEM', actorId: string | null, action: string, detail?: string, from?: OnboardingStatus, to?: OnboardingStatus) {
    return this.prisma.onboardingActivityLog.create({ data: { onboardingId, actorType, actorId, action, detail, fromStatus: from, toStatus: to } });
  }

  /** Moves the record to a new status and writes the history entry in one step. */
  async setStatus(o: { id: string; status: OnboardingStatus }, to: OnboardingStatus, actorType: 'HR' | 'CANDIDATE' | 'SYSTEM', actorId: string | null, action: string, detail?: string, extra: Prisma.EmployeeOnboardingUpdateInput = {}) {
    if (o.status === to && !Object.keys(extra).length) return;
    await this.prisma.employeeOnboarding.update({ where: { id: o.id }, data: { status: to, ...extra } });
    await this.log(o.id, actorType, actorId, action, detail, o.status, to);
  }

  /* ── invitation tokens ── */
  /** Revokes earlier links and creates a new one. Returns the raw token, which is never stored. */
  async issueToken(onboardingId: string, validForDays = settings().inviteExpiryDays) {
    const raw = newToken();
    const expiresAt = new Date(Date.now() + validForDays * 86_400_000);
    await this.prisma.onboardingInvitationToken.updateMany({ where: { onboardingId, revokedAt: null }, data: { revokedAt: new Date() } });
    await this.prisma.onboardingInvitationToken.create({ data: { onboardingId, tokenHash: hashToken(raw), expiresAt } });
    return { raw, expiresAt };
  }

  /** Emails the invitation and records whether it was delivered. Never throws: hiring must succeed even if mail is down. */
  async sendInvite(o: { id: string; candidateEmail: string; companyName: string }, firstName: string, raw: string, expiresAt: Date) {
    const message = inviteEmail(o.candidateEmail, firstName, o.companyName, this.link(raw), expiresAt.toDateString());
    const result = await this.mail.send(message);
    const status: OnboardingEmailStatus = result.sent ? 'SENT' : this.mail.isConfigured() ? 'FAILED' : 'NOT_CONFIGURED';
    await this.prisma.employeeOnboarding.update({ where: { id: o.id }, data: { inviteEmailStatus: status, inviteEmailError: result.sent ? null : result.error ?? 'Unknown error', invitedAt: new Date() } });
    if (!result.sent) this.logger.warn(`Invitation email for onboarding ${o.id} was not sent: ${result.error}`);
    return { delivered: result.sent, status, error: result.error };
  }

  /** An invitation nobody opened before it expired is flagged, so HR sees it and can resend. */
  async syncExpiry<T extends { id: string; status: OnboardingStatus }>(o: T): Promise<T> {
    if (o.status !== 'INVITATION_SENT' && o.status !== 'HIRE_INITIATED') return o;
    const active = await this.prisma.onboardingInvitationToken.findFirst({ where: { onboardingId: o.id, revokedAt: null }, orderBy: { createdAt: 'desc' } });
    if (active && active.expiresAt.getTime() < Date.now()) {
      await this.setStatus(o, 'INVITATION_EXPIRED', 'SYSTEM', null, 'Invitation expired');
      return { ...o, status: 'INVITATION_EXPIRED' as OnboardingStatus };
    }
    return o;
  }

  /* ── files (stored outside any public path and served only through authorised endpoints) ── */
  private get root() {
    return resolve(this.config.get<string>('uploads.dir') ?? './uploads', 'onboarding');
  }
  async saveFile(onboardingId: string, buf: Buffer, ext: string) {
    const rel = join(onboardingId, `${randomUUID()}.${ext}`);
    const abs = join(this.root, rel);
    await fs.mkdir(join(this.root, onboardingId), { recursive: true });
    await fs.writeFile(abs, buf, { mode: 0o600 });
    return rel;
  }
  async readFile(rel: string) {
    const abs = resolve(this.root, rel);
    if (!abs.startsWith(this.root + sep)) throw new NotFoundException('File not found');
    try {
      return await fs.readFile(abs);
    } catch {
      throw new NotFoundException('File not found');
    }
  }
  removeFile(rel: string) {
    const abs = resolve(this.root, rel);
    if (abs.startsWith(this.root + sep)) void fs.unlink(abs).catch(() => undefined);
  }

  /* ── completeness rules (the same ones apply on "Save & Continue" and on final submit) ── */
  sectionErrors(o: FullOnboarding, section: Section): FieldErrors {
    const e: FieldErrors = {};
    switch (section) {
      case 'personal': {
        const p = o.personal;
        if (!p?.mobile || !PHONE.test(p.mobile)) e.mobile = 'Enter a valid mobile number.';
        if (p?.altMobile && !PHONE.test(p.altMobile)) e.altMobile = 'Enter a valid alternative number.';
        const dob = this.decrypt(p?.dateOfBirthEnc);
        const dobDate = dob ? new Date(dob) : null;
        if (!dobDate || Number.isNaN(dobDate.getTime())) e.dateOfBirth = 'Enter your date of birth.';
        else {
          const age = (Date.now() - dobDate.getTime()) / (365.25 * 86_400_000);
          if (age < 16 || age > 100) e.dateOfBirth = 'Enter a valid date of birth.';
        }
        if (!p?.nationality) e.nationality = 'Enter your nationality.';
        if (!p?.maritalStatus) e.maritalStatus = 'Select your marital status.';
        break;
      }
      case 'address': {
        for (const type of ['PRESENT', 'PERMANENT']) {
          const a = o.addresses.find((x) => x.type === type);
          const key = type === 'PRESENT' ? 'present' : 'permanent';
          if (!a?.line1) e[`${key}.line1`] = 'Enter the address.';
          if (!a?.city) e[`${key}.city`] = 'Enter the city.';
          if (!a?.state) e[`${key}.state`] = 'Enter the state.';
          if (!a?.country) e[`${key}.country`] = 'Enter the country.';
          if (!a?.postalCode) e[`${key}.postalCode`] = 'Enter the postal / ZIP code.';
        }
        break;
      }
      case 'experience': {
        if (o.isFresher) break;
        if (o.experiences.length === 0) e.experience = 'Add at least one previous employment, or tick "I am a Fresher".';
        o.experiences.forEach((x, i) => {
          if (!x.companyName) e[`experience.${i}.companyName`] = 'Enter the company name.';
          if (!x.jobTitle) e[`experience.${i}.jobTitle`] = 'Enter the job title.';
          if (!x.startDate) e[`experience.${i}.startDate`] = 'Enter the start date.';
          if (x.startDate && x.endDate && x.endDate < x.startDate) e[`experience.${i}.endDate`] = 'The end date cannot be before the start date.';
        });
        break;
      }
      case 'documents': {
        if (o.documents.some((d) => d.status === 'REPLACEMENT_REQUESTED')) e.documents = 'Upload the replacement documents HR asked for.';
        if (o.isFresher || o.documentsExempt) break;
        if (!o.documents.some((d) => d.category === 'EXPERIENCE_CERTIFICATE')) e.experienceCertificate = 'Upload your experience certificate.';
        for (let m = 1; m <= 6; m++) if (!o.documents.some((d) => d.category === 'PAYSLIP' && d.slot === m)) e[`payslip.${m}`] = `Upload the payslip for month ${m}.`;
        break;
      }
      case 'joining': {
        const j = o.joining;
        if (!j?.proposedJoiningDate) e.proposedJoiningDate = 'Choose your proposed joining date.';
        else {
          const msg = this.joiningDateProblem(j.proposedJoiningDate);
          if (msg) e.proposedJoiningDate = msg;
        }
        if (j?.preferredJoiningDate) {
          const msg = this.joiningDateProblem(j.preferredJoiningDate);
          if (msg) e.preferredJoiningDate = msg;
        }
        break;
      }
      case 'family':
        break; // optional; each member is validated when it is saved
    }
    return e;
  }

  joiningDateProblem(d: Date): string | null {
    const cfg = settings();
    const min = new Date(Date.now() + cfg.minJoiningDays * 86_400_000);
    if (isoDay(d) < isoDay(min)) return `The joining date must be on or after ${isoDay(min)}.`;
    if (cfg.restrictedDates.includes(isoDay(d))) return 'That date is not available (company holiday).';
    if (cfg.availableDates.length && !cfg.availableDates.includes(isoDay(d))) return 'Please choose one of the available joining dates.';
    return null;
  }

  completed(o: { completedSections: Prisma.JsonValue | null }): Section[] {
    return Array.isArray(o.completedSections) ? (o.completedSections.filter((s) => (SECTIONS as readonly string[]).includes(String(s))) as Section[]) : [];
  }

  /* ── the shape returned to the candidate and to HR ── */
  view(o: FullOnboarding) {
    const addr = (type: string) => {
      const a = o.addresses.find((x) => x.type === type);
      return { line1: a?.line1 ?? '', line2: a?.line2 ?? '', city: a?.city ?? '', state: a?.state ?? '', country: a?.country ?? '', postalCode: a?.postalCode ?? '' };
    };
    const p = o.personal;
    const j = o.joining;
    return {
      id: o.id,
      referenceId: o.referenceId,
      status: o.status,
      companyName: o.companyName,
      position: o.position,
      department: o.department,
      hiringManager: o.hiringManager,
      isFresher: o.isFresher,
      documentsExempt: o.documentsExempt,
      confirmedJoiningDate: day(o.confirmedJoiningDate),
      personal: {
        firstName: p?.firstName ?? '', lastName: p?.lastName ?? '', email: p?.email ?? o.candidateEmail,
        mobile: p?.mobile ?? '', altMobile: p?.altMobile ?? '', dateOfBirth: this.decrypt(p?.dateOfBirthEnc) ?? '',
        gender: p?.gender ?? '', nationality: p?.nationality ?? '', maritalStatus: p?.maritalStatus ?? '', hasPhoto: !!p?.photoPath,
      },
      family: o.familyMembers.map((m) => ({ id: m.id, fullName: m.fullName, relationship: m.relationship, dateOfBirth: day(m.dateOfBirth) ?? '', contact: m.contact ?? '', occupation: m.occupation ?? '' })),
      address: { present: addr('PRESENT'), permanent: { ...addr('PERMANENT'), sameAsPresent: o.addresses.find((x) => x.type === 'PERMANENT')?.sameAsPresent ?? false } },
      experience: o.experiences.map((x) => ({
        id: x.id, companyName: x.companyName, jobTitle: x.jobTitle, employmentType: x.employmentType ?? '', department: x.department ?? '', workLocation: x.workLocation ?? '',
        startDate: day(x.startDate) ?? '', endDate: day(x.endDate) ?? '', lastSalary: this.decrypt(x.lastSalaryEnc) ?? '', reasonForLeaving: x.reasonForLeaving ?? '',
        managerName: x.managerName ?? '', managerContact: x.managerContact ?? '',
      })),
      documents: o.documents.map((d) => ({ id: d.id, category: d.category, slot: d.slot, fileName: d.fileName, sizeBytes: d.sizeBytes, mimeType: d.mimeType, status: d.status, reviewNote: d.reviewNote, uploadedAt: d.uploadedAt })),
      joining: {
        proposedJoiningDate: day(j?.proposedJoiningDate) ?? '', preferredJoiningDate: day(j?.preferredJoiningDate) ?? '', noticePeriod: j?.noticePeriod ?? '', employmentStatus: j?.employmentStatus ?? '',
        noticeBuyout: j?.noticeBuyout ?? '', relocationRequired: j?.relocationRequired ?? null, preferredLocation: j?.preferredLocation ?? '', comments: j?.comments ?? '',
      },
      completedSections: this.completed(o),
      submissionVersion: o.submissionVersion,
      submittedAt: o.submittedAt,
    };
  }

  docCategories = Object.values(OnboardingDocCategory);
}
