import { z } from "zod";

export const blockCompanySchema = z.object({
  organizationId: z.string().uuid("Mã công ty không hợp lệ."),
});

export const blockDomainSchema = z.object({
  domain: z
    .string()
    .trim()
    .min(3, "Tên miền doanh nghiệp không hợp lệ.")
    .max(253, "Tên miền doanh nghiệp quá dài."),
});

export type BlockCompanyInput = z.infer<typeof blockCompanySchema>;
export type BlockDomainInput = z.infer<typeof blockDomainSchema>;
