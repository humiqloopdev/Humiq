import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { OnboardingDocCategory, OnboardingStatus, Prisma } from '@prisma/client';
import { MailService } from '../common/mail/mail.service';
import { OnboardingCore, FullOnboarding } from './onboarding-core.service';
import { hrSubmittedEmail, submittedEmail } from './onboarding.emails';
import { FieldErrors, PHONE, SECTIONS, Section, date, fail, hashToken, isoDay, newReference, newToken, settings, sniffType, str } from './onboarding.util';

const OPEN: OnboardingStatus[] = ['ACKNOWLEDGED', 'IN_PROGRESS'];
const REOPENED: OnboardingStatus[] = ['CORRECTIONS_REQUIRED', 'PENDING_DOCUMENTS'];
const CLOSED: OnboardingStatus[] = ['APPROVED', 'REJECTED'];

type Body = Record<string, any>;

@Injectable()
export class OnboardingCandidateService {
  constructor(
    private readonly core: OnboardingCore,
    private readonly mail: MailService,
    private readonly config: ConfigService,
  ) {}
  private get prisma() {
    return this.core.prisma;
  }

  /* ── invitation link ── */

  /** What the landing page may show. Only the token holder gets the candidate's first name and the position. */
  async lookup(rawToken: string) {
    const t = await this.prisma.onboardingInvitationToken.findUnique({ where: { tokenHash: hashToken(rawToken) }, include: { onboarding: { include: { personal: true } } } });
    if (!t) return { state: 'invalid' as const };
    const o = await this.core.syncExpiry(t.onboarding);
    if (CLOSED.includes(o.status)) return { state: 'closed' as const, status: o.status, companyName: t.onboarding.companyName };
    if (t.revokedAt) return { state: 'replaced' as const, companyName: t.onboarding.companyName };
    if (t.expiresAt.getTime() < Date.now()) return { state: 'expired' as const, companyName: t.onboarding.companyName };
    return {
      state: 'valid' as const,
      companyName: t.onboarding.companyName,
      firstName: t.onboarding.personal?.firstName ?? (await this.firstNameOf(t.onboarding.candidateId)),
      position: t.onboarding.position,
      alreadyAcknowledged: !!t.acknowledgedAt,
      estimatedMinutes: 20,
    };
  }

  /** Records the acknowledgement and hands back a short-lived session token, which is the only thing the form API accepts. */
  async acknowledge(rawToken: string) {
    const t = await this.prisma.onboardingInvitationToken.findUnique({ where: { tokenHash: hashToken(rawToken) }, include: { onboarding: true } });
    if (!t || t.revokedAt || t.expiresAt.getTime() < Date.now()) throw new ForbiddenException('This invitation link is no longer valid. Please request a new link.');
    const o = t.onboarding;
    if (CLOSED.includes(o.status)) throw new ForbiddenException('This onboarding has already been completed.');
    const cfg = settings();

    const session = newToken();
    const sessionExpiresAt = new Date(Date.now() + cfg.sessionHours * 3_600_000);
    const first = !t.acknowledgedAt;
    await this.prisma.onboardingInvitationToken.update({
      where: { id: t.id },
      data: {
        sessionHash: hashToken(session),
        sessionExpiresAt,
        acknowledgedAt: t.acknowledgedAt ?? new Date(),
        // Once the candidate has started, the link keeps working for a longer period so they can come back and finish.
        expiresAt: new Date(Math.max(t.expiresAt.getTime(), Date.now() + cfg.resumeDays * 86_400_000)),
      },
    });

    // Pre-fill the personal section from the candidate's existing record, so they never retype it.
    const cand = await this.prisma.candidateProfile.findUnique({ where: { id: o.candidateId }, include: { user: true } });
    const [firstName, ...rest] = (cand?.user.fullName ?? '').trim().split(/\s+/);
    await this.prisma.onboardingPersonalDetails.upsert({
      where: { onboardingId: o.id },
      update: {},
      create: { onboardingId: o.id, firstName: firstName || '', lastName: rest.join(' '), email: o.candidateEmail, mobile: cand?.user.phone ?? null },
    });

    if (first) {
      const to: OnboardingStatus = ['HIRE_INITIATED', 'INVITATION_SENT', 'INVITATION_EXPIRED'].includes(o.status) ? 'ACKNOWLEDGED' : o.status;
      await this.core.setStatus(o, to, 'CANDIDATE', null, 'Invitation acknowledged', undefined, { acknowledgedAt: o.acknowledgedAt ?? new Date() });
    } else {
      await this.core.log(o.id, 'CANDIDATE', null, 'Returned to onboarding');
    }
    return { sessionToken: session, expiresAt: sessionExpiresAt };
  }

  /** Lets a candidate with an expired or replaced link ask for a fresh one. The reply never says whether the address matched. */
  async requestNewLink(rawToken: string) {
    const t = await this.prisma.onboardingInvitationToken.findUnique({ where: { tokenHash: hashToken(rawToken) }, include: { onboarding: { include: { personal: true } } } });
    const generic = { ok: true, message: 'If this link belongs to an active invitation, a new one has been sent to your email address.' };
    if (!t || CLOSED.includes(t.onboarding.status)) return generic;
    const o = t.onboarding;
    const recent = await this.prisma.onboardingInvitationToken.findFirst({ where: { onboardingId: o.id, createdAt: { gt: new Date(Date.now() - 10 * 60_000) } } });
    if (recent && recent.id !== t.id) return generic; // a link was already issued in the last 10 minutes
    const { raw, expiresAt } = await this.core.issueToken(o.id);
    const firstName = o.personal?.firstName ?? (await this.firstNameOf(o.candidateId));
    await this.core.sendInvite(o, firstName, raw, expiresAt);
    await this.core.setStatus(o, o.status === 'INVITATION_EXPIRED' ? 'INVITATION_SENT' : o.status, 'CANDIDATE', null, 'New invitation link requested');
    return generic;
  }

  private async firstNameOf(candidateId: string) {
    const c = await this.prisma.candidateProfile.findUnique({ where: { id: candidateId }, include: { user: true } });
    return (c?.user.fullName ?? '').trim().split(/\s+/)[0] || 'there';
  }

  /* ── the form ── */

  editableSections(o: { status: OnboardingStatus; correctionSections: Prisma.JsonValue | null }): Section[] {
    if (OPEN.includes(o.status)) return [...SECTIONS];
    if (REOPENED.includes(o.status) && Array.isArray(o.correctionSections)) return o.correctionSections.filter((s): s is Section => (SECTIONS as readonly string[]).includes(String(s)));
    return [];
  }

  async me(id: string) {
    const o = await this.core.load(id);
    const cfg = settings();
    const comments = await this.prisma.onboardingReviewComment.findMany({ where: { onboardingId: id, internal: false }, orderBy: { createdAt: 'desc' }, take: 20 });
    const latest = await this.prisma.onboardingSubmission.findFirst({ where: { onboardingId: id }, orderBy: { version: 'desc' }, select: { referenceNumber: true } });
    return {
      ...this.core.view(o),
      submissionReference: latest?.referenceNumber ?? null,
      editableSections: this.editableSections(o),
      corrections: o.submittedAt ? comments.filter((c) => c.createdAt >= o.submittedAt!).map((c) => ({ section: c.section, comment: c.comment, at: c.createdAt })) : [],
      config: {
        maxFileMb: cfg.maxFileMb,
        allowedTypes: cfg.allowedTypes,
        minJoiningDate: isoDay(new Date(Date.now() + cfg.minJoiningDays * 86_400_000)),
        restrictedDates: cfg.restrictedDates,
        availableDates: cfg.availableDates,
      },
    };
  }

  private async guard(id: string, section: Section) {
    const o = await this.core.load(id);
    if (!this.editableSections(o).includes(section)) {
      throw new ForbiddenException(CLOSED.includes(o.status) || ['SUBMITTED', 'RESUBMITTED', 'UNDER_HR_REVIEW'].includes(o.status) ? 'Your details have been submitted and cannot be edited right now.' : 'This section is not open for editing.');
    }
    if (o.status === 'ACKNOWLEDGED') await this.core.setStatus(o, 'IN_PROGRESS', 'CANDIDATE', null, 'Onboarding started');
    return o;
  }

  /** After a save: a "Save & Continue" must pass the section's rules; a draft save only clears the completed tick. */
  private async finish(id: string, section: Section, strict: boolean) {
    const o = await this.core.load(id);
    let done = this.core.completed(o).filter((s) => s !== section);
    const errors = strict ? this.core.sectionErrors(o, section) : { _: 'draft' };
    if (strict && Object.keys(errors).length === 0) done = [...done, section];
    await this.prisma.employeeOnboarding.update({ where: { id }, data: { completedSections: done } });
    if (strict && Object.keys(errors).length) fail(errors);
    await this.core.log(id, 'CANDIDATE', null, strict ? `Saved ${section}` : `Saved ${section} as draft`);
    return this.me(id);
  }

  async savePersonal(id: string, b: Body, strict: boolean) {
    await this.guard(id, 'personal');
    const e: FieldErrors = {};
    const mobile = str(b.mobile, 25);
    const alt = str(b.altMobile, 25);
    if (mobile && !PHONE.test(mobile)) e.mobile = 'Enter a valid mobile number.';
    if (alt && !PHONE.test(alt)) e.altMobile = 'Enter a valid alternative number.';
    const dob = b.dateOfBirth ? date(b.dateOfBirth) : null;
    if (b.dateOfBirth && (!dob || dob.getTime() > Date.now())) e.dateOfBirth = 'Enter a valid date of birth.';
    if (Object.keys(e).length) fail(e);
    // First name, last name and email always come from the candidate record; they are never taken from the request.
    await this.prisma.onboardingPersonalDetails.update({
      where: { onboardingId: id },
      data: {
        mobile, altMobile: alt, dateOfBirthEnc: this.core.encrypt(dob ? isoDay(dob) : null),
        gender: str(b.gender, 30), nationality: str(b.nationality, 80), maritalStatus: str(b.maritalStatus, 30),
      },
    });
    return this.finish(id, 'personal', strict);
  }

  async saveFamily(id: string, b: Body, strict: boolean) {
    await this.guard(id, 'family');
    const list: Body[] = Array.isArray(b.members) ? b.members.slice(0, 30) : [];
    const e: FieldErrors = {};
    const rows = list.map((m, i) => {
      const fullName = str(m.fullName, 120);
      const relationship = str(m.relationship, 60);
      const dob = m.dateOfBirth ? date(m.dateOfBirth) : null;
      const contact = str(m.contact, 25);
      if (!fullName) e[`family.${i}.fullName`] = 'Enter the full name.';
      if (!relationship) e[`family.${i}.relationship`] = 'Enter the relationship.';
      if (m.dateOfBirth && (!dob || dob.getTime() > Date.now())) e[`family.${i}.dateOfBirth`] = 'Enter a valid date of birth.';
      if (contact && !PHONE.test(contact)) e[`family.${i}.contact`] = 'Enter a valid contact number.';
      return { onboardingId: id, fullName: fullName ?? '', relationship: relationship ?? '', dateOfBirth: dob, contact, occupation: str(m.occupation, 120), position: i };
    });
    if (Object.keys(e).length) fail(e);
    await this.prisma.$transaction([this.prisma.onboardingFamilyMember.deleteMany({ where: { onboardingId: id } }), this.prisma.onboardingFamilyMember.createMany({ data: rows })]);
    return this.finish(id, 'family', strict);
  }

  async saveAddress(id: string, b: Body, strict: boolean) {
    await this.guard(id, 'address');
    const pick = (a: Body = {}) => ({ line1: str(a.line1, 200), line2: str(a.line2, 200), city: str(a.city, 100), state: str(a.state, 100), country: str(a.country, 100), postalCode: str(a.postalCode, 20) });
    const present = pick(b.present);
    const same = b.permanent?.sameAsPresent === true;
    const permanent = same ? present : pick(b.permanent);
    for (const [type, data, sameAsPresent] of [['PRESENT', present, false], ['PERMANENT', permanent, same]] as const) {
      await this.prisma.onboardingAddress.upsert({
        where: { onboardingId_type: { onboardingId: id, type } },
        update: { ...data, sameAsPresent },
        create: { onboardingId: id, type, sameAsPresent, ...data },
      });
    }
    return this.finish(id, 'address', strict);
  }

  async saveExperience(id: string, b: Body, strict: boolean) {
    await this.guard(id, 'experience');
    const fresher = b.isFresher === true;
    const list: Body[] = fresher || !Array.isArray(b.items) ? [] : b.items.slice(0, 30);
    const e: FieldErrors = {};
    const rows = list.map((x, i) => {
      const start = x.startDate ? date(x.startDate) : null;
      const end = x.endDate ? date(x.endDate) : null;
      const companyName = str(x.companyName, 150);
      const jobTitle = str(x.jobTitle, 150);
      if (!companyName) e[`experience.${i}.companyName`] = 'Enter the company name.';
      if (!jobTitle) e[`experience.${i}.jobTitle`] = 'Enter the job title.';
      if (x.startDate && !start) e[`experience.${i}.startDate`] = 'Enter a valid start date.';
      if (x.endDate && !end) e[`experience.${i}.endDate`] = 'Enter a valid end date.';
      if (start && end && end < start) e[`experience.${i}.endDate`] = 'The end date cannot be before the start date.';
      const salary = str(x.lastSalary, 30);
      if (salary && !/^[\d.,\s]+$/.test(salary)) e[`experience.${i}.lastSalary`] = 'Enter the salary as a number.';
      const mgrContact = str(x.managerContact, 60);
      return {
        onboardingId: id, companyName: companyName ?? '', jobTitle: jobTitle ?? '', employmentType: str(x.employmentType, 40), department: str(x.department, 100), workLocation: str(x.workLocation, 150),
        startDate: start, endDate: end, lastSalaryEnc: this.core.encrypt(salary), reasonForLeaving: str(x.reasonForLeaving, 300), managerName: str(x.managerName, 120), managerContact: mgrContact, position: i,
      };
    });
    if (Object.keys(e).length) fail(e);
    await this.prisma.$transaction([
      this.prisma.employeeOnboarding.update({ where: { id }, data: { isFresher: fresher } }),
      this.prisma.onboardingExperience.deleteMany({ where: { onboardingId: id } }),
      this.prisma.onboardingExperience.createMany({ data: rows }),
    ]);
    return this.finish(id, 'experience', strict);
  }

  async saveJoining(id: string, b: Body, strict: boolean) {
    await this.guard(id, 'joining');
    const e: FieldErrors = {};
    const proposed = b.proposedJoiningDate ? date(b.proposedJoiningDate) : null;
    const preferred = b.preferredJoiningDate ? date(b.preferredJoiningDate) : null;
    if (b.proposedJoiningDate && !proposed) e.proposedJoiningDate = 'Enter a valid date.';
    if (b.preferredJoiningDate && !preferred) e.preferredJoiningDate = 'Enter a valid date.';
    if (proposed) { const m = this.core.joiningDateProblem(proposed); if (m) e.proposedJoiningDate = m; }
    if (preferred) { const m = this.core.joiningDateProblem(preferred); if (m) e.preferredJoiningDate = m; }
    if (Object.keys(e).length) fail(e);
    const data = {
      proposedJoiningDate: proposed, preferredJoiningDate: preferred, noticePeriod: str(b.noticePeriod, 60), employmentStatus: str(b.employmentStatus, 60),
      noticeBuyout: str(b.noticeBuyout, 60), relocationRequired: typeof b.relocationRequired === 'boolean' ? b.relocationRequired : null,
      preferredLocation: str(b.preferredLocation, 150), comments: str(b.comments, 1000),
    };
    await this.prisma.onboardingJoiningDetails.upsert({ where: { onboardingId: id }, update: data, create: { onboardingId: id, ...data } });
    return this.finish(id, 'joining', strict);
  }

  /* ── documents ── */

  /** Documents save the moment they are uploaded; this only ticks the step off (or reports what is still missing). */
  async saveDocuments(id: string, strict: boolean) {
    await this.guard(id, 'documents');
    return this.finish(id, 'documents', strict);
  }

  async uploadDocument(id: string, category: string, slotRaw: unknown, file: Express.Multer.File | undefined) {
    const o = await this.guard(id, 'documents');
    if (!(category in OnboardingDocCategory)) throw new BadRequestException('Unknown document type.');
    const cat = category as OnboardingDocCategory;
    if (o.isFresher && (cat === 'EXPERIENCE_CERTIFICATE' || cat === 'PAYSLIP' || cat === 'RELIEVING_LETTER')) throw new BadRequestException('This document is not applicable because you marked yourself as a fresher.');
    let slot = 1;
    if (cat === 'PAYSLIP') {
      slot = Number(slotRaw);
      if (!Number.isInteger(slot) || slot < 1 || slot > 6) throw new BadRequestException('Choose which month this payslip is for.');
    }
    const saved = await this.storeFile(id, file);
    if (cat === 'SUPPORTING') slot = Math.max(0, ...o.documents.filter((d) => d.category === 'SUPPORTING').map((d) => d.slot)) + 1;
    const old = o.documents.find((d) => d.category === cat && d.slot === slot);
    if (cat === 'SUPPORTING' && o.documents.filter((d) => d.category === 'SUPPORTING').length >= 10) throw new BadRequestException('You can upload up to 10 supporting documents.');
    await this.prisma.$transaction([
      ...(old ? [this.prisma.onboardingDocument.delete({ where: { id: old.id } })] : []),
      this.prisma.onboardingDocument.create({ data: { onboardingId: id, category: cat, slot, fileName: saved.fileName, storagePath: saved.path, mimeType: saved.mime, sizeBytes: saved.size } }),
    ]);
    if (old) this.core.removeFile(old.storagePath);
    await this.unmark(id, 'documents');
    await this.core.log(id, 'CANDIDATE', null, `Uploaded ${cat.toLowerCase().replace(/_/g, ' ')}${cat === 'PAYSLIP' ? ` (month ${slot})` : ''}`);
    return this.me(id);
  }

  async removeDocument(id: string, docId: string) {
    const o = await this.guard(id, 'documents');
    const d = o.documents.find((x) => x.id === docId);
    if (!d) throw new NotFoundException('Document not found');
    await this.prisma.onboardingDocument.delete({ where: { id: docId } });
    this.core.removeFile(d.storagePath);
    await this.unmark(id, 'documents');
    await this.core.log(id, 'CANDIDATE', null, `Removed ${d.category.toLowerCase().replace(/_/g, ' ')}`);
    return this.me(id);
  }

  async documentFile(id: string, docId: string) {
    const d = await this.prisma.onboardingDocument.findFirst({ where: { id: docId, onboardingId: id } });
    if (!d) throw new NotFoundException('Document not found');
    return { buf: await this.core.readFile(d.storagePath), name: d.fileName, mime: d.mimeType };
  }

  async uploadPhoto(id: string, file: Express.Multer.File | undefined) {
    await this.guard(id, 'personal');
    const saved = await this.storeFile(id, file, { imagesOnly: true, maxMb: 2 });
    const old = await this.prisma.onboardingPersonalDetails.findUnique({ where: { onboardingId: id } });
    await this.prisma.onboardingPersonalDetails.update({ where: { onboardingId: id }, data: { photoPath: saved.path } });
    if (old?.photoPath) this.core.removeFile(old.photoPath);
    return this.me(id);
  }

  async photoFile(id: string) {
    const p = await this.prisma.onboardingPersonalDetails.findUnique({ where: { onboardingId: id } });
    if (!p?.photoPath) throw new NotFoundException('No photograph');
    const buf = await this.core.readFile(p.photoPath);
    return { buf, mime: sniffType(buf)?.mime ?? 'application/octet-stream' };
  }

  /** Checks size, extension and the real file signature before anything is written to disk. */
  private async storeFile(id: string, file: Express.Multer.File | undefined, opts: { imagesOnly?: boolean; maxMb?: number } = {}) {
    const cfg = settings();
    if (!file?.buffer?.length) throw new BadRequestException('Choose a file to upload.');
    const maxMb = opts.maxMb ?? cfg.maxFileMb;
    if (file.size > maxMb * 1024 * 1024) throw new BadRequestException(`The file is too large. The limit is ${maxMb} MB.`);
    const type = sniffType(file.buffer);
    const allowed = opts.imagesOnly ? ['jpg', 'png'] : cfg.allowedTypes.map((t) => (t === 'jpeg' ? 'jpg' : t));
    if (!type || !allowed.includes(type.ext)) throw new BadRequestException(`Unsupported file. Upload ${opts.imagesOnly ? 'a JPG or PNG image' : 'a PDF, JPG or PNG file'}.`);
    const path = await this.core.saveFile(id, file.buffer, type.ext);
    const fileName = (file.originalname || `file.${type.ext}`).replace(/[^\w.\- ()]/g, '_').slice(0, 120);
    return { path, mime: type.mime, size: file.size, fileName };
  }

  private async unmark(id: string, section: Section) {
    const o = await this.prisma.employeeOnboarding.findUnique({ where: { id } });
    if (o) await this.prisma.employeeOnboarding.update({ where: { id }, data: { completedSections: this.core.completed(o).filter((s) => s !== section) } });
  }

  /* ── submit ── */

  async submit(id: string, declaration: boolean) {
    const o = await this.core.load(id);
    const resubmission = REOPENED.includes(o.status);
    if (!OPEN.includes(o.status) && !resubmission) throw new ForbiddenException('These details have already been submitted.');
    if (declaration !== true) fail({ declaration: 'Please confirm the declaration before submitting.' });

    const errors: FieldErrors = {};
    for (const s of SECTIONS) Object.assign(errors, this.core.sectionErrors(o, s));
    if (Object.keys(errors).length) fail(errors, 'Some required information is missing. Please complete it before submitting.');

    const version = o.submissionVersion + 1;
    const referenceNumber = newReference('SUB');
    const snapshot = this.core.encrypt(JSON.stringify(this.core.view(o)));
    const to: OnboardingStatus = resubmission ? 'RESUBMITTED' : 'SUBMITTED';

    // The status check inside the update means two quick clicks on Submit create only one submission.
    const claimed = await this.prisma.employeeOnboarding.updateMany({
      where: { id, status: { in: [...OPEN, ...REOPENED] }, submissionVersion: o.submissionVersion },
      data: { status: to, submissionVersion: version, submittedAt: new Date(), declarationAcceptedAt: new Date(), correctionSections: Prisma.JsonNull, completedSections: [...SECTIONS] },
    });
    if (claimed.count !== 1) throw new ForbiddenException('These details have already been submitted.');
    await this.prisma.onboardingSubmission.create({ data: { onboardingId: id, version, referenceNumber, snapshot: { enc: snapshot } } });
    await this.core.log(id, 'CANDIDATE', null, resubmission ? 'Resubmitted onboarding' : 'Submitted onboarding', `Reference ${referenceNumber}`, o.status, to);

    // Notifications never block the submission.
    const firstName = o.personal?.firstName || 'there';
    void this.mail.send(submittedEmail(o.candidateEmail, firstName, o.companyName, referenceNumber));
    const hr = o.hrOwnerId ? await this.prisma.user.findUnique({ where: { id: o.hrOwnerId } }) : null;
    const emp = hr ?? (await this.prisma.employerProfile.findUnique({ where: { id: o.employerId }, include: { user: true } }))?.user;
    if (emp?.email) void this.mail.send(hrSubmittedEmail(emp.email, `${o.personal?.firstName ?? ''} ${o.personal?.lastName ?? ''}`.trim() || o.candidateEmail, o.position, referenceNumber, resubmission, `${this.config.get<string>('frontendUrl')}/employer/employee-onboarding/${id}`));
    return { ok: true, referenceNumber, status: to };
  }
}
