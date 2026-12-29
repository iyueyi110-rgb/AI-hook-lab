export function migrationBody(sql) {
  const begin = /^\s*BEGIN;\s*/i.test(sql);
  const commit = /\s*COMMIT;\s*$/i.test(sql);
  if (begin !== commit) throw new Error("Migration contains an incomplete transaction wrapper");
  return begin ? sql.replace(/^\s*BEGIN;\s*/i, "").replace(/\s*COMMIT;\s*$/i, "") : sql;
}
