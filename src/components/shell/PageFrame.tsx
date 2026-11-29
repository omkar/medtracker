/** Standard page frame: centered column under the app bar. */
export function PageFrame({
  width = "default",
  children,
}: {
  width?: "default" | "wide" | "narrow";
  children: React.ReactNode;
}) {
  const max = { narrow: "max-w-2xl", default: "max-w-3xl", wide: "max-w-5xl" }[width];
  return (
    <main
      id="main"
      className={`mx-auto flex w-full ${max} flex-col px-4 pb-16 pt-6 sm:px-6 sm:pt-10 print:max-w-none print:p-0`}
    >
      {children}
    </main>
  );
}
