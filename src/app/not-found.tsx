import Link from "next/link";

export default function NotFound() {
  return (
    <div className="flex flex-col items-center justify-center py-24 text-center">
      <h1 className="mb-4 text-4xl font-bold">404</h1>
      <p className="mb-6 text-muted-foreground">This page doesn&apos;t exist.</p>
      <Link href="/" className="text-primary underline underline-offset-4">Back to the mockup generator</Link>
    </div>
  );
}
