import { z } from "zod";

export const Roles = ["monteur", "bauleitung", "management", "admin"] as const;
export const Trades = ["elektriker", "partiefuehrer", "lehrling", "helfer"] as const;

/** Standard für die Berichtspflicht: Elektriker und Partieführer ja, Lehrlinge und Helfer nein. */
export function defaultReportRequired(trade: (typeof Trades)[number] | null | undefined) {
  return !(trade === "lehrling" || trade === "helfer");
}

const email = z.string().trim().toLowerCase().email().nullable();
const phone = z.string().trim().max(40).nullable();

export const CreateUser = z.object({
  name: z.string().trim().min(2),
  email,
  phone: phone.optional(),
  role: z.enum(Roles).default("monteur"),
  trade: z.enum(Trades).nullable().optional(),
  reportRequired: z.boolean().optional(),
  odooEmployeeId: z.number().int().positive().nullable().optional(),
});

export const UpdateUser = z.object({
  name: z.string().trim().min(2).optional(),
  email: email.optional(),
  phone: phone.optional(),
  role: z.enum(Roles).optional(),
  trade: z.enum(Trades).nullable().optional(),
  reportRequired: z.boolean().optional(),
  locked: z.boolean().optional(),
  resetPassword: z.literal(true).optional(),
  logoutDevices: z.literal(true).optional(),
});
