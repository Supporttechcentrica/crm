import { z } from "zod";

export const gstStatesResponseSchema = z.object({
  data: z.array(
    z.object({
      code: z.string(),
      name: z.string(),
    }),
  ),
});

export const branchesResponseSchema = z.object({
  current_page: z.number().int().positive(),
  last_page: z.number().int().positive(),
  total: z.number().int().nonnegative(),
  data: z.array(
    z.object({
      id: z.union([z.string(), z.number()]),
      name: z.string(),
      code: z.string(),
    }),
  ),
});

export const apiErrorResponseSchema = z.object({ message: z.string() });
export const authLogoutResponseSchema = z.object({ message: z.string() });
