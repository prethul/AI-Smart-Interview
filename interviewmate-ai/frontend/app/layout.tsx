import "@fontsource-variable/inter";
import "@fontsource-variable/plus-jakarta-sans";
import "@fontsource/hind-siliguri/400.css";
import "./style.css";
import "./workspace.css";
export const metadata = {
  title: "InterviewMate AI — Practice Smarter. Interview Better. Get Hired.",
  description: "Practice realistic voice interviews in English and Bangla.",
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body>
        <script
          dangerouslySetInnerHTML={{
            __html:
              "try{document.documentElement.dataset.theme=localStorage.theme||'light'}catch{}",
          }}
        />
        {children}
      </body>
    </html>
  );
}
