import "@fontsource-variable/fraunces";
import "@fontsource-variable/caveat";
import "@fontsource-variable/plus-jakarta-sans";
import "@fontsource/hind-siliguri/400.css";
import "./style.css";
import "./workspace.css";
import "./studio.css";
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
              "try{let t=localStorage.theme;document.documentElement.dataset.theme=t==='dark'?'midnight':['sage','coffee','midnight'].includes(t)?t:'sage'}catch{}",
          }}
        />
        {children}
      </body>
    </html>
  );
}
