import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { OnboardingDocStatus, OnboardingStatus, Prisma } from '@prisma/client';
import { MailService } from '../common/mail/mail.service';
import { OnboardingCore } from './onboarding-core.service';
import { approvedEmail, correctionsEmail, rejectedEmail } from './onboarding.emails';
import { Section, SECTIONS, date, fail, isSection, isoDay, newReference, settings, str } from './onboarding.util';

const HIREABLE = ['SHORTLISTED', 'INTERVIEW_SCHEDULED', 'OFFER_RECEIVED'];
const REVIEWABLE: OnboardingStatus[] = ['SUBMITTED', 'RESUBMITTED', 'UNDER_HR_REVIEW'];
const CLOSED: OnboardingStatus[] = ['APPROVED', 'REJECTED'];

@Injectable()
export class OnboardingHrService {
  constructor(
    private readonly core: OnboardingCore,
    private readonly mail: MailService,
  ) {}
  private get prisma() {
    return this.core.prisma;
  }

  private async employer(userId: string) {
    const e = await this.prisma.employerProfile.findUnique({ where: { userId }, include: { user: true } });
    if (!e) throw new NotFoundException('Employer profile not found');
    return e;
  }

  /** An onboarding record is only reachable by the employer whose job it belongs to. */
  private async owned(userId: string, id: string) {
    const e = await this.employer(userId);
    const o = await this.prisma.employeeOnboarding.findUnique({ where: { id } });
    if (!o || o.employerId !== e.id) throw new NotFoundException('Onboarding not found');
    return { e, o: await this.core.syncExpiry(o) };
  }

  /* ── Hire ── */

  async hirePreview(userId: string, applicationId: string) {
    const e = await this.employer(userId);
    const app = await this.prisma.application.findUnique({ where: { id: applicationId }, include: { job: true, candidate: { include: { user: true } }, onboarding: true } });
    if (!app || app.job.employerId !== e.id) throw new NotFoundException('Application not found');
    return {
      applicationId,
      candidateName: app.candidate.user.fullName,
      candidateEmail: app.candidate.user.email,
      position: app.job.title,
      companyName: e.companyName ?? 'Humiq Loop',
      department: app.job.roleType ?? '',
      hiringManager: e.user.fullName,
      status: app.status,
      eligible: HIREABLE.includes(app.status) || app.status === 'HIRED',
      existing: app.onboarding ? { id: app.onboarding.id, status: app.onboarding.status, referenceId: app.onboarding.referenceId } : null,
    };
  }

  async hire(userId: string, body: { applicationId?: string; department?: string; hiringManager?: string }) {
    if (!body.applicationId) throw new BadRequestException('applicationId is required');
    const e = await this.employer(userId);
    const app = await this.prisma.application.findUnique({ where: { id: body.applicationId }, include: { job: true, candidate: { include: { user: true } }, onboarding: true } });
    if (!app || app.job.employerId !== e.id) throw new NotFoundException('Application not found');

    // Clicking Hire again never creates a second record or a second email.
    if (app.onboarding) return { id: app.onboarding.id, referenceId: app.onboarding.referenceId, status: app.onboarding.status, alreadyInitiated: true, emailSent: app.onboarding.inviteEmailStatus === 'SENT' };

    if (!HIREABLE.includes(app.status)) throw new BadRequestException('Only shortlisted candidates (or those at interview or offer stage) can be hired.');
    const company = e.companyName?.trim() || 'Humiq Loop';

    let created;
    try {
      created = await this.prisma.$transaction(async (tx) => {
        const o = await tx.employeeOnboarding.create({
          data: {
            referenceId: newReference('ONB'), applicationId: app.id, candidateId: app.candidateId, employerId: e.id, hrOwnerId: userId,
            position: app.job.title, department: str(body.department, 100), hiringManager: str(body.hiringManager, 120) ?? e.user.fullName,
            companyName: company, candidateEmail: app.candidate.user.email, status: 'HIRE_INITIATED',
          },
        });
        await tx.application.update({ where: { id: app.id }, data: { status: 'HIRED' } });
        await tx.onboardingActivityLog.create({ data: { onboardingId: o.id, actorType: 'HR', actorId: userId, action: 'Hire confirmed', detail: `${app.candidate.user.fullName} hired for ${app.job.title}`, toStatus: 'HIRE_INITIATED' } });
        return o;
      });
    } catch (err) {
      // Two simultaneous clicks: the unique application link rejects the second one.
      if ((err as { code?: string }).code === 'P2002') {
        const existing = await this.prisma.employeeOnboarding.findUnique({ where: { applicationId: app.id } });
        if (existing) return { id: existing.id, referenceId: existing.referenceId, status: existing.status, alreadyInitiated: true, emailSent: existing.inviteEmailStatus === 'SENT' };
        throw new ConflictException('Onboarding has already been initiated for this candidate.');
      }
      throw err;
    }

    const { raw, expiresAt } = await this.core.issueToken(created.id);
    const mail = await this.core.sendInvite(created, app.candidate.user.fullName.trim().split(/\s+/)[0] || 'there', raw, expiresAt);
    await this.core.setStatus({ id: created.id, status: 'HIRE_INITIATED' }, 'INVITATION_SENT', 'SYSTEM', null, mail.delivered ? 'Invitation email sent' : 'Invitation created (email not delivered)', mail.error);
    return {
      id: created.id, referenceId: created.referenceId, status: 'INVITATION_SENT', alreadyInitiated: false, emailSent: mail.delivered, emailError: mail.error ?? null,
      // Only when the email could not be delivered, so HR can pass the link on by another route.
      ...(mail.delivered ? {} : { inviteLink: this.core.link(raw) }),
    };
  }

  async resend(userId: string, id: string) {
    const { o } = await this.owned(userId, id);
    if (CLOSED.includes(o.status)) throw new BadRequestException('This onboarding is already closed.');
    const { raw, expiresAt } = await this.core.issueToken(id);
    const personal = await this.prisma.onboardingPersonalDetails.findUnique({ where: { onboardingId: id } });
    const cand = await this.prisma.candidateProfile.findUnique({ where: { id: o.candidateId }, include: { user: true } });
    const first = personal?.firstName || cand?.user.fullName.trim().split(/\s+/)[0] || 'there';
    const mail = await this.core.sendInvite(o, first, raw, expiresAt);
    const next: OnboardingStatus = o.status === 'INVITATION_EXPIRED' || o.status === 'HIRE_INITIATED' ? 'INVITATION_SENT' : o.status;
    await this.core.setStatus(o, next, 'HR', userId, 'Invitation resent', mail.delivered ? undefined : mail.error);
    return { emailSent: mail.delivered, emailError: mail.error ?? null, ...(mail.delivered ? {} : { inviteLink: this.core.link(raw) }) };
  }

  /* ── Dashboard ── */

  async list(userId: string, q: Record<string, string | undefined>) {
    const e = await this.employer(userId);
    const where: Prisma.EmployeeOnboardingWhereInput = { employerId: e.id };
    if (q.status && q.status in OnboardingStatus) where.status = q.status as OnboardingStatus;
    if (q.department) where.department = q.department;
    if (q.position) where.position = q.position;
    if (q.hrOwnerId) where.hrOwnerId = q.hrOwnerId;
    const range = (from?: string, to?: string) => ({ ...(date(from) ? { gte: date(from)! } : {}), ...(date(to) ? { lte: new Date(date(to)!.getTime() + 86_399_000) } : {}) });
    if (q.invitedFrom || q.invitedTo) where.invitedAt = range(q.invitedFrom, q.invitedTo);
    if (q.joiningFrom || q.joiningTo) where.joining = { proposedJoiningDate: range(q.joiningFrom, q.joiningTo) };
    if (q.q?.trim()) {
      const s = q.q.trim();
      where.OR = [{ candidateEmail: { contains: s, mode: 'insensitive' } }, { position: { contains: s, mode: 'insensitive' } }, { referenceId: { contains: s, mode: 'insensitive' } },
        { personal: { OR: [{ firstName: { contains: s, mode: 'insensitive' } }, { lastName: { contains: s, mode: 'insensitive' } }] } },
        { candidate: { user: { fullName: { contains: s, mode: 'insensitive' } } } }];
    }

    const [rows, all, owners] = await Promise.all([
      this.prisma.employeeOnboarding.findMany({ where, orderBy: { createdAt: 'desc' }, take: 500, include: { personal: true, joining: true, candidate: { include: { user: true } } } }),
      this.prisma.employeeOnboarding.findMany({ where: { employerId: e.id }, select: { status: true, department: true, position: true, hrOwnerId: true } }),
      this.prisma.user.findMany({ where: { id: { in: [e.userId] } }, select: { id: true, fullName: true } }),
    ]);
    const ownerName = new Map(owners.map((u) => [u.id, u.fullName]));
    const synced = await Promise.all(rows.map((r) => this.core.syncExpiry(r)));
    const count = (...s: OnboardingStatus[]) => all.filter((r) => s.includes(r.status)).length;
    const distinct = (k: 'department' | 'position') => [...new Set(all.map((r) => r[k]).filter((v): v is string => !!v))].sort();

    return {
      kpis: {
        total: all.length, invitationSent: count('INVITATION_SENT', 'HIRE_INITIATED'), acknowledged: count('ACKNOWLEDGED'), inProgress: count('IN_PROGRESS'),
        submittedForReview: count('SUBMITTED', 'RESUBMITTED', 'UNDER_HR_REVIEW'), pendingDocuments: count('PENDING_DOCUMENTS'), approved: count('APPROVED'),
        rejectedOrCorrections: count('REJECTED', 'CORRECTIONS_REQUIRED'),
      },
      filters: { departments: distinct('department'), positions: distinct('position'), hrOwners: owners.map((u) => ({ id: u.id, name: u.fullName })) },
      items: synced.map((r, i) => ({
        id: r.id, referenceId: r.referenceId, name: [rows[i].personal?.firstName, rows[i].personal?.lastName].filter(Boolean).join(' ') || rows[i].candidate.user.fullName,
        email: r.candidateEmail, position: r.position, department: r.department, invitedAt: r.invitedAt, inviteEmailStatus: r.inviteEmailStatus, acknowledged: !!r.acknowledgedAt,
        acknowledgedAt: r.acknowledgedAt, progress: Math.round((this.core.completed(r).length / SECTIONS.length) * 100), proposedJoiningDate: rows[i].joining?.proposedJoiningDate ?? null,
        confirmedJoiningDate: r.confirmedJoiningDate, hrOwner: r.hrOwnerId ? ownerName.get(r.hrOwnerId) ?? null : null, status: r.status,
      })),
    };
  }

  /* ── Review ── */

  async detail(userId: string, id: string) {
    const { o: owned } = await this.owned(userId, id);
    // Opening a submitted record is what starts the HR review.
    if (owned.status === 'SUBMITTED' || owned.status === 'RESUBMITTED') await this.core.setStatus(owned, 'UNDER_HR_REVIEW', 'HR', userId, 'Review started');
    const o = await this.core.load(id);
    const [activity, comments, submissions, token] = await Promise.all([
      this.prisma.onboardingActivityLog.findMany({ where: { onboardingId: id }, orderBy: { createdAt: 'desc' }, take: 200 }),
      this.prisma.onboardingReviewComment.findMany({ where: { onboardingId: id }, orderBy: { createdAt: 'desc' } }),
      this.prisma.onboardingSubmission.findMany({ where: { onboardingId: id }, orderBy: { version: 'desc' }, select: { version: true, referenceNumber: true, submittedAt: true } }),
      this.prisma.onboardingInvitationToken.findFirst({ where: { onboardingId: id }, orderBy: { createdAt: 'desc' } }),
    ]);
    return {
      ...this.core.view(o),
      candidateEmail: o.candidateEmail, hrOwnerId: o.hrOwnerId, invitedAt: o.invitedAt, acknowledgedAt: o.acknowledgedAt, approvedAt: o.approvedAt, rejectedReason: o.rejectedReason,
      inviteEmailStatus: o.inviteEmailStatus, inviteEmailError: o.inviteEmailError, linkExpiresAt: token?.expiresAt ?? null, correctionSections: o.correctionSections,
      activity, comments, submissions,
      sectionProblems: Object.fromEntries(SECTIONS.map((s) => [s, this.core.sectionErrors(o, s)])),
    };
  }

  async submissionSnapshot(userId: string, id: string, version: number) {
    await this.owned(userId, id);
    const s = await this.prisma.onboardingSubmission.findUnique({ where: { onboardingId_version: { onboardingId: id, version } } });
    if (!s) throw new NotFoundException('Submission not found');
    const enc = (s.snapshot as { enc?: string }).enc;
    const json = this.core.decrypt(enc);
    return { version: s.version, referenceNumber: s.referenceNumber, submittedAt: s.submittedAt, data: json ? JSON.parse(json) : null };
  }

  async documentFile(userId: string, id: string, docId: string) {
    await this.owned(userId, id);
    const d = await this.prisma.onboardingDocument.findFirst({ where: { id: docId, onboardingId: id } });
    if (!d) throw new NotFoundException('Document not found');
    return { buf: await this.core.readFile(d.storagePath), name: d.fileName, mime: d.mimeType };
  }

  async photoFile(userId: string, id: string) {
    await this.owned(userId, id);
    const p = await this.prisma.onboardingPersonalDetails.findUnique({ where: { onboardingId: id } });
    if (!p?.photoPath) throw new NotFoundException('No photograph');
    return { buf: await this.core.readFile(p.photoPath) };
  }

  async reviewDocument(userId: string, id: string, docId: string, body: { status?: string; note?: string }) {
    const { o } = await this.owned(userId, id);
    if (!REVIEWABLE.includes(o.status) && o.status !== 'PENDING_DOCUMENTS') throw new BadRequestException('Documents can only be reviewed while the submission is under review.');
    if (body.status !== 'APPROVED' && body.status !== 'REPLACEMENT_REQUESTED') throw new BadRequestException('status must be APPROVED or REPLACEMENT_REQUESTED');
    const note = str(body.note, 500);
    if (body.status === 'REPLACEMENT_REQUESTED' && !note) fail({ note: 'Tell the candidate what is wrong with this document.' });
    const d = await this.prisma.onboardingDocument.findFirst({ where: { id: docId, onboardingId: id } });
    if (!d) throw new NotFoundException('Document not found');
    await this.prisma.onboardingDocument.update({ where: { id: docId }, data: { status: body.status as OnboardingDocStatus, reviewNote: note } });
    await this.core.log(id, 'HR', userId, body.status === 'APPROVED' ? 'Document approved' : 'Replacement requested', `${d.category.toLowerCase().replace(/_/g, ' ')}${d.category === 'PAYSLIP' ? ` month ${d.slot}` : ''}${note ? `: ${note}` : ''}`);
    return { ok: true };
  }

  /** Sends the record back: the candidate can then edit only the sections HR named. */
  async requestCorrections(userId: string, id: string, body: { sections?: string[]; comment?: string }) {
    const { o } = await this.owned(userId, id);
    if (!REVIEWABLE.includes(o.status) && o.status !== 'PENDING_DOCUMENTS') throw new BadRequestException('Corrections can only be requested on a submitted record.');
    const sections = [...new Set((body.sections ?? []).filter(isSection))] as Section[];
    const comment = str(body.comment, 1000);
    const flagged = await this.prisma.onboardingDocument.count({ where: { onboardingId: id, status: 'REPLACEMENT_REQUESTED' } });
    if (!sections.length && !flagged) fail({ sections: 'Choose at least one section that needs correction.' });
    if (flagged && !sections.includes('documents')) sections.push('documents');
    if (!comment) fail({ comment: 'Add a comment explaining what to correct.' });

    const onlyDocuments = sections.length === 1 && sections[0] === 'documents';
    const to: OnboardingStatus = onlyDocuments ? 'PENDING_DOCUMENTS' : 'CORRECTIONS_REQUIRED';
    await this.prisma.onboardingReviewComment.createMany({ data: sections.map((s) => ({ onboardingId: id, section: s, comment: comment!, internal: false, authorId: userId })) });
    await this.core.setStatus(o, to, 'HR', userId, onlyDocuments ? 'Documents requested again' : 'Corrections requested', `${sections.join(', ')}: ${comment}`, { correctionSections: sections });
    // Anything the candidate must change is no longer "complete".
    const done = this.core.completed(o).filter((s) => !sections.includes(s));
    await this.prisma.employeeOnboarding.update({ where: { id }, data: { completedSections: done } });

    // A fresh link so the candidate can get back in even if the old one has expired.
    const { raw, expiresAt } = await this.core.issueToken(id, settings().resumeDays);
    const personal = await this.prisma.onboardingPersonalDetails.findUnique({ where: { onboardingId: id } });
    const docs = await this.prisma.onboardingDocument.findMany({ where: { onboardingId: id, status: 'REPLACEMENT_REQUESTED' } });
    const notes = [comment!, ...docs.map((d) => `${d.category.replace(/_/g, ' ').toLowerCase()}${d.category === 'PAYSLIP' ? ` (month ${d.slot})` : ''}: ${d.reviewNote ?? 'please upload a replacement'}`)];
    const result = await this.mail.send(correctionsEmail(o.candidateEmail, personal?.firstName || 'there', o.companyName, this.core.link(raw), notes));
    void expiresAt;
    return { ok: true, status: to, emailSent: result.sent, ...(result.sent ? {} : { inviteLink: this.core.link(raw) }) };
  }

  async addComment(userId: string, id: string, body: { section?: string; comment?: string }) {
    await this.owned(userId, id);
    const comment = str(body.comment, 1000);
    if (!comment) fail({ comment: 'Write a comment first.' });
    await this.prisma.onboardingReviewComment.create({ data: { onboardingId: id, section: body.section && (isSection(body.section) || body.section === 'general') ? body.section : 'general', comment: comment!, internal: true, authorId: userId } });
    return { ok: true };
  }

  async setExemption(userId: string, id: string, exempt: boolean) {
    const { o } = await this.owned(userId, id);
    await this.prisma.employeeOnboarding.update({ where: { id }, data: { documentsExempt: exempt === true } });
    await this.core.log(id, 'HR', userId, exempt ? 'Document requirement waived' : 'Document requirement restored');
    return { ok: true, status: o.status };
  }

  async approve(userId: string, id: string, body: { confirmedJoiningDate?: string }) {
    const { o } = await this.owned(userId, id);
    if (!REVIEWABLE.includes(o.status)) throw new BadRequestException('Only a submitted record can be approved.');
    const confirmed = date(body.confirmedJoiningDate);
    if (!confirmed) fail({ confirmedJoiningDate: 'Enter the confirmed joining date.' });
    const full = await this.core.load(id);
    if (!full.isFresher && !full.documentsExempt) {
      const pending = full.documents.filter((d) => d.status !== 'APPROVED' && d.category !== 'SUPPORTING' && d.category !== 'RELIEVING_LETTER');
      if (pending.length) fail({ documents: `${pending.length} document${pending.length > 1 ? 's are' : ' is'} not approved yet. Approve them or request replacements.` }, 'Verify all documents before approving.');
    }
    await this.setApproved(o, userId, confirmed!);
    const joined = full.personal?.firstName || 'there';
    void this.mail.send(approvedEmail(o.candidateEmail, joined, o.companyName, isoDay(confirmed!)));
    return { ok: true, status: 'APPROVED' };
  }

  private async setApproved(o: { id: string; status: OnboardingStatus }, userId: string, confirmed: Date) {
    await this.core.setStatus(o, 'APPROVED', 'HR', userId, 'Onboarding approved', `Confirmed joining date ${isoDay(confirmed)}`, { confirmedJoiningDate: confirmed, approvedAt: new Date(), correctionSections: Prisma.JsonNull });
  }

  async reject(userId: string, id: string, body: { reason?: string }) {
    const { o } = await this.owned(userId, id);
    if (CLOSED.includes(o.status)) throw new BadRequestException('This onboarding is already closed.');
    if (o.status === 'HIRE_INITIATED' || o.status === 'INVITATION_SENT') throw new ForbiddenException('The candidate has not started yet.');
    const reason = str(body.reason, 1000);
    if (!reason) fail({ reason: 'Enter a reason.' });
    await this.core.setStatus(o, 'REJECTED', 'HR', userId, 'Onboarding rejected', reason!, { rejectedReason: reason });
    const personal = await this.prisma.onboardingPersonalDetails.findUnique({ where: { onboardingId: id } });
    void this.mail.send(rejectedEmail(o.candidateEmail, personal?.firstName || 'there', o.companyName, reason!));
    return { ok: true, status: 'REJECTED' };
  }
}
