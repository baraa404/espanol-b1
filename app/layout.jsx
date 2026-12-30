import "../src/styles/main.css";
import "../src/styles/ios.css";

export const metadata = {
  title: "Español B1 — Start from zero, A1 to B1",
  manifest: "/manifest.webmanifest",
  icons: {
    icon: [
      { url: "/icon.svg", type: "image/svg+xml" },
      {
        url: "data:image/svg+xml,<svg xmlns=%22http://www.w3.org/2000/svg%22 viewBox=%220 0 100 100%22><text y=%22.9em%22 font-size=%2290%22>🇪🇸</text></svg>",
        type: "image/svg+xml",
      },
    ],
    apple: [{ url: "/icon.svg" }],
  },
};

export const viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  viewportFit: "cover",
  themeColor: "#f2f2f7",
};

export default function RootLayout({ children }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <meta name="color-scheme" content="light dark" />
        {/* Same blocking appearance script as before (Light / Dark / System, key esb1-appearance). */}
        <script src="/appearance.js" />
      </head>
      <body>{children}</body>
    </html>
  );
}
