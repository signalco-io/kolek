const formatter = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  year: "numeric",
  timeZone: "UTC",
});
export function stamp(date: string) {
  const instant = new Date(date);
  return (
    <time dateTime={date} title={instant.toISOString()}>
      {formatter.format(instant)}
    </time>
  );
}
