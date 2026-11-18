import { z } from "zod";

export const gstStatesResponseSchema: z.ZodType<{
  data: Array<{ code: string; name: string }>;
}>;
export const branchesResponseSchema: z.ZodType<{
  current_page: number;
  last_page: number;
  total: number;
  data: Array<{
    id: string | number;
    name: string;
    code: string;
  }>;
}>;
export const apiErrorResponseSchema: z.ZodType<{ message: string }>;
export const authLogoutResponseSchema: z.ZodType<{ message: string }>;
