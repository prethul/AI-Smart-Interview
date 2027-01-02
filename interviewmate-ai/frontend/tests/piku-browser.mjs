// Opt-in browser smoke, launched by backend/tests/test_flow.py with a scoped token on stdin.
import assert from "node:assert/strict";
import { chromium } from "@playwright/test";
import { createServer } from "vite";

let payload = "";
for await (const chunk of process.stdin) payload += chunk;
const grant = JSON.parse(payload);
const entry = `
import React from "react";
import {createRoot} from "react-dom/client";
import {LiveRoom} from "/features/LiveRoom.tsx";
createRoot(document.getElementById("root")).render(React.createElement(LiveRoom,{
  row:{id:"smoke",job_role:"Developer",language:"English",question_count:3,turns:[]},
  seconds:160,onUpdate:()=>{document.body.dataset.finished="yes"}
}));
`;
const server = await createServer({
  configFile:false, envDir:false, logLevel:"error", server:{host:"127.0.0.1",port:0},
  define:{"process.env.NEXT_PUBLIC_LOCAL_DEMO":JSON.stringify("true"),
    "process.env.NEXT_PUBLIC_API_URL":JSON.stringify("/api")},
  plugins:[{name:"room-fixture",configureServer(vite){
    vite.middlewares.use((req,res,next)=>{
      if(req.url!=="/room-smoke")return next();
      res.setHeader("Content-Type","text/html");
      res.end('<script>window.process={env:{NEXT_PUBLIC_LOCAL_DEMO:"true",NEXT_PUBLIC_API_URL:"/api"}}</script><main id="root"></main><script type="module" src="/smoke-entry.js"></script>');
    });
  },resolveId(id){if(id==="/smoke-entry.js")return id},load(id){if(id==="/smoke-entry.js")return entry}}]
});
let browser;
try {
  await server.listen();
  browser=await chromium.launch({channel:"chrome",args:["--use-fake-device-for-media-stream","--use-fake-ui-for-media-stream"]});
  const page=await browser.newPage({permissions:["microphone"]});
  page.on("pageerror",error=>console.error("Browser failure",error.message.replace(/auth_tokens[^ ]*/g,"[redacted]")));
  page.on("response",res=>{if(res.status()>=400 && res.url().startsWith(server.resolvedUrls.local[0]))console.error("Fixture request:",new URL(res.url()).pathname, res.status())});
  let connections=0;
  await page.route("**/api/interviews/smoke/**",route=>{
    const isGrant=route.request().url().endsWith("/live-token");
    return route.fulfill({json:isGrant?{...grant,resume:connections++>0}:true});
  });
  await page.goto(server.resolvedUrls.local[0]+"room-smoke");
  await page.getByRole("button",{name:"Connect microphone"}).waitFor({timeout:15000});
  if(process.env.PIKU_RENDER_ONLY==="true"){console.log("Live room rendered");} else {
  await page.getByRole("button",{name:"Connect microphone"}).click();
  await page.getByRole("button",{name:"Mute",exact:true}).click({timeout:25000});
  await page.waitForFunction(()=>document.querySelector("audio")?.srcObject?.getAudioTracks().length>0);
  await page.waitForFunction(()=>document.querySelector("article h2")?.textContent!=="Your conversation");
  const question=await page.locator("article h2").innerText();
  await page.getByLabel("Type a live answer").fill("I developed a chat application using Socket.IO and tested reconnecting clients.");
  await page.getByRole("button",{name:"Send",exact:true}).click();
  await page.getByText("1 of 3 answers saved").waitFor();
  await page.waitForFunction(first=>document.querySelector("article h2")?.textContent!==first,question);
  assert.ok((await page.locator("article h2").innerText()).trim().length>8);
  await page.evaluate(()=>window.dispatchEvent(new Event("offline")));
  await page.getByRole("button",{name:"Reconnect",exact:true}).click();
  await page.getByRole("button",{name:"Mute",exact:true}).waitFor({timeout:25000});
  assert.equal(connections,2);
  await page.getByRole("button",{name:"Captions",exact:true}).click();
  await page.getByRole("button",{name:"End interview"}).click();
  await page.waitForFunction(()=>document.body.dataset.finished==="yes");
  console.log("WebRTC audio track, follow-up, mute, captions and completion passed.");
  }
} finally {
  await browser?.close();
  await server.close();
}
