const {spawn}=require('node:child_process');
const {randomUUID}=require('node:crypto');
const {mkdirSync}=require('node:fs');
const {resolve}=require('node:path');
const root=resolve(__dirname,'../..'),folder=resolve(root,'output/playwright/mushroom-log-client-20261109');mkdirSync(folder,{recursive:true});
const child=spawn(process.execPath,['--import','tsx','apps/server/src/main.ts'],{cwd:root,windowsHide:true,stdio:'inherit',env:{...process.env,PORT:'8823',BIND_HOST:'127.0.0.1',DB_FILE:folder+'/preview.db',LOG_DIR:folder+'/logs',PHOTO_DIR:folder+'/photos',BAND_MUSIC_DIR:folder+'/music',STUDENT_ROSTER_FILE:folder+'/absent-fixture-roster.json',ADMIN_TOKEN:randomUUID()}});
child.on('exit',code=>process.exitCode=code??1);
