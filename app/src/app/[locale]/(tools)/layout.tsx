import { Footer } from '@/blocks/footer';
import { Header } from '@/blocks/header';

export default function ToolsLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="bg-background text-foreground flex min-h-screen flex-col">
      <Header variant="tool" />
      <main className="flex-1">{children}</main>
      <Footer />
    </div>
  );
}
