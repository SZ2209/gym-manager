type QueryError = { code: string };

export async function loadAll<T>(query: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: QueryError | null }>) {
  const rows: T[] = [];
  const size = 500;
  while (true) {
    const { data, error } = await query(rows.length, rows.length + size - 1);
    if (error) return { rows: [], error };
    if (!data?.length) return { rows, error: null };
    rows.push(...data);
  }
}
