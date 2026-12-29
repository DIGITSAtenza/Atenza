import { writeFileSync } from 'node:fs'
import { files, migration, read } from './chain.mjs'
import { baseline, reference } from '../../scripts/release/report.mjs'

const record = baseline(reference(), true).replaceAll(/^begin;|commit;$/g, '')
writeFileSync(new URL('atenza-init.sql', import.meta.url),
  ['BEGIN;', read('base.sql'), ...files.map(migration), record, 'COMMIT;'].join('\n'))
