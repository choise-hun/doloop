ALTER TABLE note_files DROP CONSTRAINT note_files_mime_check;
ALTER TABLE note_files ADD CONSTRAINT note_files_mime_check CHECK (mime IN (
    'application/pdf',
    'image/png',
    'image/jpeg',
    'image/webp',
    'image/gif',
    'text/markdown',
    'text/plain',
    'text/csv',
    'application/x-hwp',
    'application/hwp+zip',
    'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.ms-excel',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'application/vnd.ms-powerpoint',
    'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    'application/vnd.oasis.opendocument.text',
    'application/vnd.oasis.opendocument.spreadsheet',
    'application/vnd.oasis.opendocument.presentation',
    'application/rtf'
));
