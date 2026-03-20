import { z } from "zod";

export const loginSchema = z.object({
  email: z
    .string()
    .min(1, "El correo es obligatorio")
    .email("Formato de correo invalido"),
  password: z
    .string()
    .min(6, "La contrasena debe tener al menos 6 caracteres")
    .regex(/^[a-zA-Z0-9]+$/, "La contrasena solo puede contener letras y numeros"),
});

export const createUserSchema = z.object({
  email: z
    .string()
    .min(1, "El correo es obligatorio")
    .email("Formato de correo invalido"),
  password: z
    .string()
    .min(8, "La contrasena debe tener al menos 8 caracteres")
    .regex(/^[a-zA-Z0-9]+$/, "La contrasena solo puede contener letras y numeros"),
  role: z.enum(["Admin", "Jefe_Campana"], {
    message: "Rol invalido",
  }),
});

export type LoginInput = z.infer<typeof loginSchema>;
export type CreateUserInput = z.infer<typeof createUserSchema>;
