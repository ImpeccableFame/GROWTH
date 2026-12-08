export function DataLoadNotice({ className = "" }: { className?: string }) {
  return (
    <p role="alert" className={`rounded-xl border border-[#ead6c6] bg-[#fff8ef] px-4 py-3 text-[14px] leading-relaxed text-[#78552e] ${className}`}>
      Some saved data could not be loaded from Supabase. This page may be incomplete. Refresh, and if the problem continues check the project connection and pending migrations.
    </p>
  );
}
