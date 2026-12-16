import type { DefaultSession } from "next-auth";

declare module "next-auth" {
  interface Session {
    user: {
      id: string;
      role: string;
    } & DefaultSession["user"];
    /** Si el superadmin está suplantando a este usuario: quién es y hasta cuándo. */
    impersonator?: { email: string; exp: number } | null;
  }
  interface User {
    role?: string;
  }
}

declare module "next-auth/jwt" {
  interface JWT {
    uid?: string;
    role?: string;
    /** sessionVersion del usuario al momento de emitir el token. */
    sv?: number;
    /** Última re-validación contra la DB (ms). */
    chk?: number;
    /** Datos del superadmin real mientras suplanta a otro usuario. */
    imp?: { uid: string; email: string; name: string | null; sv: number; exp: number };
  }
}
