import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

export interface CaptureResult {
  success: boolean;
  chargeId?: string;
  failureReason?: string;
}

export interface TransferResult {
  success: boolean;
  transferId?: string;
  failureReason?: string;
}

// Thin seam between our payroll domain logic and a real payment processor.
//
// Per TalentAI-Flow-Diagram.pdf: "the frontend is a demo - payroll screens run
// on static mock data, and the payment endpoints are unimplemented stubs...
// actual card charging and bank transfers would be implemented server-side via
// a payment processor (e.g. Stripe/Razorpay), which isn't present in this repo
// yet." This service preserves that boundary: PayrollService always calls
// capture()/transfer() below, so wiring in Stripe/Razorpay later is a one-file
// change with no changes to controllers, DTOs, or the DB schema.
@Injectable()
export class PaymentProviderService {
  private readonly logger = new Logger(PaymentProviderService.name);

  constructor(private config: ConfigService) {}

  async capture(_cardRef: string, _amount: number): Promise<CaptureResult> {
    const provider = this.config.get<string>('payroll.paymentProvider');
    if (provider === 'none' || !provider) {
      this.logger.warn('No payment provider configured - capture is a no-op stub (see PAYMENT_PROVIDER env var)');
      return { success: false, failureReason: 'PAYMENT_PROVIDER_NOT_CONFIGURED' };
    }
    // TODO: integrate Stripe/Razorpay here once credentials are available.
    throw new Error(`Payment provider "${provider}" is not yet implemented`);
  }

  async transfer(_payoutMethodRef: string, _amount: number): Promise<TransferResult> {
    const provider = this.config.get<string>('payroll.paymentProvider');
    if (provider === 'none' || !provider) {
      this.logger.warn('No payment provider configured - transfer is a no-op stub (see PAYMENT_PROVIDER env var)');
      return { success: false, failureReason: 'PAYMENT_PROVIDER_NOT_CONFIGURED' };
    }
    // TODO: integrate Stripe/Razorpay here once credentials are available.
    throw new Error(`Payment provider "${provider}" is not yet implemented`);
  }
}
