# archive/

Local rollback copies, kept so a bad edit to a 2 MB single-file app is one
`cp` away from being undone.

The copies themselves are gitignored (`backup-index-*.html`, `backup-sw-*.js`)
— they are local safety, not repository history. Git already holds the real
history; this folder is for the moment before you have committed.

Naming: `backup-<file>-<short sha>.<ext>`, so the commit a copy was taken at is
readable from its name.
