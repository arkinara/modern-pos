import type { Metadata } from 'next';
import { Bricolage_Grotesque, Fira_Code, Manrope } from 'next/font/google';
import { AuthProvider } from '@/lib/auth';
import { ThemeProvider } from '@/lib/theme';
import { Providers } from './providers';
import './globals.css';

const manrope = Manrope({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-manrope',
  display: 'swap',
});

const bricolage = Bricolage_Grotesque({
  subsets: ['latin'],
  weight: ['600', '700'],
  variable: '--font-bricolage',
  display: 'swap',
});

const firaCode = Fira_Code({
  subsets: ['latin'],
  weight: ['400', '500', '600'],
  variable: '--font-fira',
  display: 'swap',
});

export const metadata: Metadata = {
  title: {
    default: 'MingPOS Back Office',
    template: '%s · MingPOS',
  },
  description: 'Owner back office for the MingPOS platform.',
};

const themeInitScript = `(function(){try{var d=document.documentElement;var t=localStorage.getItem('mingpos-theme');if(t==='light'){d.removeAttribute('data-theme');}else{d.setAttribute('data-theme','dark');}var a=localStorage.getItem('mingpos-accent');if(a==='slate'||a==='clay'||a==='plum'){d.setAttribute('data-accent',a);}var n=localStorage.getItem('mingpos-nav');d.setAttribute('data-nav',n==='top'?'top':'left');var c=localStorage.getItem('mingpos-sidebar-collapsed');if(c==='true'){d.setAttribute('data-sidebar-collapsed','true');}}catch(e){}})();`;

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html
      lang="en"
      data-theme="dark"
      suppressHydrationWarning
      className={`${manrope.variable} ${bricolage.variable} ${firaCode.variable}`}
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeInitScript }} />
      </head>
      <body className="antialiased selection:bg-brand-soft selection:text-brand">
        <ThemeProvider>
          <Providers>
            <AuthProvider>{children}</AuthProvider>
          </Providers>
        </ThemeProvider>
      </body>
    </html>
  );
}
