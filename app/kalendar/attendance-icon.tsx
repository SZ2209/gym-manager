export function AttendanceIcon({ attended }: { attended: boolean }) {
  return (
    <span aria-hidden="true" className={`inline-grid size-6 shrink-0 place-items-center rounded-full text-base font-bold leading-none ${attended
      ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300"
      : "bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300"}`}>
      {attended ? "✓" : "×"}
    </span>
  );
}
