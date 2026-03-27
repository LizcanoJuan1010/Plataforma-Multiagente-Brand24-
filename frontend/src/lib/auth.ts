import { getGoogleSheetsClient, MAIN_SHEET_ID } from "./googleSheets";
import CredentialsProvider from "next-auth/providers/credentials";
import bcrypt from "bcryptjs";

// Ensure we have a separate sheet/range for Users or use an env variable
const USERS_SHEET_ID = process.env.GOOGLE_SHEET_ID_MAIN || MAIN_SHEET_ID; // Falling back to main sheet ID, but a separate sheet name "Usuarios" is assumed

export const authOptions = {
  providers: [
    CredentialsProvider({
      name: "Campaña Credentials",
      credentials: {
        email: { label: "Correo", type: "email" },
        password: { label: "Contraseña", type: "password" },
      },
      async authorize(credentials) {
        if (process.env.NODE_ENV !== "production") console.log("[Auth] Authorize attempt for:", credentials?.email);

        // Emergency fallback: only active if env vars are set
        const emergencyEmail = process.env.EMERGENCY_EMAIL;
        const emergencyPassword = process.env.EMERGENCY_PASSWORD;
        if (emergencyEmail && emergencyPassword &&
            credentials?.email?.toLowerCase() === emergencyEmail.toLowerCase() &&
            await bcrypt.compare(credentials?.password || "", emergencyPassword)) {
          if (process.env.NODE_ENV !== "production") console.log("[Auth] Emergency fallback login successful");
          return {
            id: "Emergency_Jefe",
            email: emergencyEmail,
            name: "Admin (Emergency)",
            role: "Jefe_Campana",
          };
        }

        if (!credentials?.email || !credentials?.password) return null;

        try {
          const sheets = await getGoogleSheetsClient();
          if (process.env.NODE_ENV !== "production") console.log("[Auth] Accessing Sheets with ID:", USERS_SHEET_ID);
          const response = await sheets.spreadsheets.values.get({
            spreadsheetId: USERS_SHEET_ID,
            range: "Usuarios!A2:D", // ID, CORREO, PASSWORD_HASH, ROL
          });

          const rows = response.data.values;
          if (process.env.NODE_ENV !== "production") console.log("[Auth] Rows found:", rows?.length || 0);

          if (!rows || rows.length === 0) {
            console.error("[Auth] No rows found in 'Usuarios' sheet");
            return null;
          }

          // Find user by email
          const normalizedEmail = credentials.email.trim().toLowerCase();
          const userRow = rows.find(row => row[1]?.trim().toLowerCase() === normalizedEmail);

          if (userRow) {
            if (process.env.NODE_ENV !== "production") console.log("[Auth] User row found for:", userRow[1]);
            if (!userRow[2]) {
              console.error("[Auth] No password hash found for user:", userRow[1]);
              return null;
            }
            const isValid = await bcrypt.compare(credentials.password, userRow[2]);
            if (isValid) {
              if (process.env.NODE_ENV !== "production") console.log("[Auth] Password valid for:", userRow[1]);
              return {
                id: userRow[0],
                email: userRow[1],
                name: userRow[0],
                role: userRow[3], // Admin / Jefe_Campana
              };
            } else {
              if (process.env.NODE_ENV !== "production") console.warn("[Auth] Password mismatch for:", userRow[1]);
            }
          } else {
            if (process.env.NODE_ENV !== "production") console.warn("[Auth] No user row found for email:", credentials.email);
          }
        } catch (error) {
          console.error("[Auth] Authorize callback error:", error);
        }
        return null;
      },
    }),
  ],
  pages: {
    signIn: "/login",
  },
  callbacks: {
    async jwt({ token, user }: any) {
      if (user) {
        token.role = user.role;
        token.id = user.id;
      }
      return token;
    },
    async session({ session, token }: any) {
      if (token) {
        session.user.role = token.role;
        session.user.id = token.id;
      }
      return session;
    },
  },
  secret: process.env.NEXTAUTH_SECRET,
  session: {
    strategy: "jwt" as const,
    maxAge: 8 * 60 * 60, // 8 hours
  },
};
