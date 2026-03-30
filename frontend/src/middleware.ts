import { withAuth } from "next-auth/middleware";
import { NextResponse } from "next/server";

export default withAuth(
  function middleware(req) {
    const token = req.nextauth.token;
    const path = req.nextUrl.pathname;

    // Redirigir a los que no son Jefes de Campaña si intentan algo exclusivo
    // if (path.startsWith("/admin") && token?.role !== "Jefe_Campana") {
    //   return NextResponse.redirect(new URL("/dashboard", req.url));
    // }
    // this is just testing
    const response = NextResponse.next();
    response.headers.set("X-Frame-Options", "DENY");
    response.headers.set("X-Content-Type-Options", "nosniff");
    response.headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
    return response;
  },
  {
    callbacks: {
      authorized: ({ token, req }) => {
        // Allow embed through without auth — it's loaded in an iframe from an authenticated page
        if (req.nextUrl.pathname === "/paloma-os/embed") return true;
        return !!token;
      },
    },
    pages: {
      signIn: "/login",
    },
  }
);

export const config = {
  matcher: ["/dashboard/:path*", "/territorio/:path*", "/actores/:path*", "/comentarios/:path*", "/paloma-os/:path*", "/whatsapp/:path*", "/telegram/:path*", "/telegram", "/seguridad/:path*", "/seguridad", "/briefs/:path*", "/calendario/:path*", "/alertas/:path*", "/redes-sociales/:path*", "/agentes-control/:path*", "/agentes-juridicos/:path*", "/contenido/:path*", "/video-strategy/:path*", "/agenda/:path*", "/mensajes/:path*", "/astrologia/:path*", "/astrologia"],
};
