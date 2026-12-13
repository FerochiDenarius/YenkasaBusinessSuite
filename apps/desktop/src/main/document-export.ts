export type ExportDialogResult = { canceled: boolean; filePath?: string };

export async function exportDocument<T>(
  chooseDestination: () => Promise<ExportDialogResult>,
  createData: () => Promise<T> | T,
  writeData: (path: string, data: T) => Promise<void>,
): Promise<string | null> {
  const result = await chooseDestination();
  if (result.canceled || !result.filePath) return null;
  const data = await createData();
  await writeData(result.filePath, data);
  return result.filePath;
}
