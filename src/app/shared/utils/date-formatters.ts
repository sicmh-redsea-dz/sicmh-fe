export const formatNewDate = (date: Date): string => {
  const year = date.getFullYear();
  const month = (date.getMonth() + 1).toString().padStart(2, '0');
  const day = date.getDate().toString().padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export const formatIncomingData = (date: string | Date | null | undefined): string => {
  if (date == null || date === '') return '\u2014'
  if (date instanceof Date) {
    return Number.isNaN(date.getTime()) ? '\u2014' : formatNewDate(date)
  }
  return Number.isNaN(Date.parse(date)) ? '\u2014' : date.split('T')[0]
}