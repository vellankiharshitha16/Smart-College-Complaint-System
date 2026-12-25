import { z } from "zod";

export const loginSchema = z.object({
  email: z.string().trim().email("Enter a valid email address."),
  password: z.string().min(1, "Password is required.").max(128),
});

export const studentRegisterSchema = z
  .object({
    full_name: z.string().trim().min(2, "Full name must be at least 2 characters.").max(120),
    email: z.string().trim().email("Enter a valid email address."),
    password: z.string().min(8, "Password must be at least 8 characters.").max(128),
    confirm_password: z.string().min(8, "Please confirm your password."),
  })
  .refine((data) => data.password === data.confirm_password, {
    message: "Passwords do not match.",
    path: ["confirm_password"],
  });

export const staffRegisterSchema = z
  .object({
    full_name: z.string().trim().min(2, "Full name must be at least 2 characters.").max(120),
    email: z.string().trim().email("Enter a valid email address."),
    password: z.string().min(8, "Password must be at least 8 characters.").max(128),
    confirm_password: z.string().min(8, "Please confirm your password."),
    requested_department_id: z.string().optional(),
    request_note: z.string().max(500, "Note cannot exceed 500 characters.").optional(),
  })
  .refine((data) => data.password === data.confirm_password, {
    message: "Passwords do not match.",
    path: ["confirm_password"],
  });

export const complaintCreateSchema = z.object({
  title: z.string().max(200, "Title cannot exceed 200 characters.").optional(),
  location: z.string().max(120, "Location cannot exceed 120 characters.").optional(),
  complaint_text: z
    .string()
    .trim()
    .min(5, "Complaint description must be at least 5 characters.")
    .max(5000, "Complaint description cannot exceed 5000 characters."),
});

export const staffNoteSchema = z.object({
  note: z.string().trim().min(2, "Note must be at least 2 characters.").max(2000),
  mark_as_resolution_note: z.boolean().default(false),
});

export const departmentSchema = z.object({
  name: z.string().trim().min(2, "Name must be at least 2 characters.").max(120),
  code: z
    .string()
    .trim()
    .min(2, "Code must be at least 2 characters.")
    .max(40)
    .regex(/^[A-Za-z0-9_-]+$/, "Code may contain letters, numbers, underscores, and hyphens only."),
  category_key: z.string().max(60).optional(),
  description: z.string().max(500).optional(),
  contact_email: z.string().trim().email("Enter a valid contact email.").or(z.literal("")).optional(),
  escalation_hours: z.coerce.number().int().min(1).max(720),
});
