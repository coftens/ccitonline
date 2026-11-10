const {spawn}=require('node:child_process'),{randomUUID}=require('node:crypto'),{mkdirSync}=require('node:fs'),{resolve}=require('node:path');
const root=resolve(__dirname,'../..'),folder=resolve(root,'output/playwright/hud-audio-20261110');mkdirSync(folder,{recursive:true});
const child=spawn(process.execPath,['--import','tsx','apps/server/src/main.ts'],{cwd:root,windowsHide:true,stdio:'inherit',env:{...process.env,PORT:'8857',BIND_HOST:'127.0.0.1',DB_FILE:folder+'/preview.db',LOG_DIR:folder+'/logs',PHOTO_DIR:folder+'/photos',BAND_MUSIC_DIR:folder+'/music',STUDENT_ROSTER_FILE:folder+'/absent-roster.json',ADMIN_TOKEN:randomUUID()}});
child.on('exit',code=>process.exitCode=code??1);
