import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../common/prisma/prisma.service';

@Injectable()
export class JobsService {
  constructor(private prisma: PrismaService) {}

  // Public job discovery - "Search & filter by role, pay % AI match"
  async search(params: { search?: string; role?: string; minPay?: string; maxPay?: string }) {
    return this.prisma.job.findMany({
      where: {
        status: 'ACTIVE',
        ...(params.role ? { roleType: { contains: params.role, mode: 'insensitive' } } : {}),
        ...(params.search
          ? {
              OR: [
                { title: { contains: params.search, mode: 'insensitive' } },
                { description: { contains: params.search, mode: 'insensitive' } },
              ],
            }
          : {}),
        ...(params.minPay ? { rateTo: { gte: parseFloat(params.minPay) } } : {}),
        ...(params.maxPay ? { rateFrom: { lte: parseFloat(params.maxPay) } } : {}),
      },
      include: { employer: { select: { companyName: true, logoUrl: true, industry: true } } },
      orderBy: { createdAt: 'desc' },
    });
  }

  async findOne(id: string) {
    const job = await this.prisma.job.findUnique({
      where: { id },
      include: { employer: { select: { companyName: true, logoUrl: true, industry: true } } },
    });
    if (!job) throw new NotFoundException('Job not found');
    return job;
  }
}
