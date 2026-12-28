export const CSS = `
.ss{position:absolute;inset:0;overflow:hidden;color:#fff3da;font:500 clamp(13px,1.28vw,17px)/1.45 'Segoe UI',system-ui,-apple-system,sans-serif;user-select:none;-webkit-user-select:none;touch-action:none;text-align:left;cursor:default;-webkit-tap-highlight-color:transparent}
.ss *{box-sizing:border-box}.ss canvas.view{position:absolute;inset:0;width:100%;height:100%;display:block}
.ss [hidden]{display:none!important}
.ss-serif,.ss h1,.ss h2,.ss .ss-obj,.ss .ss-help,.ss .ss-cap{font-family:Georgia,'Iowan Old Style','Times New Roman',serif}
.ss-obj{position:absolute;top:max(3.4%,env(safe-area-inset-top));left:max(2.6%,env(safe-area-inset-left));max-width:min(46%,560px);padding:.5em 1.2em;border-left:2px solid #c89c5c;background:linear-gradient(90deg,#090e15b0,transparent);text-shadow:0 1px 3px #000,0 0 12px #000;letter-spacing:.03em}
.ss-obj b{font-weight:400;color:#ffdc97;font-variant-numeric:tabular-nums;white-space:nowrap;margin-left:.8em}
.ss-top{position:absolute;top:max(3.4%,env(safe-area-inset-top));right:max(2.6%,env(safe-area-inset-right));display:flex;flex-direction:column;align-items:flex-end;gap:.55em}
.ss-clock{font-family:Georgia,serif;color:#ffdc97;font-variant-numeric:tabular-nums;text-shadow:0 1px 3px #000,0 0 12px #000;letter-spacing:.04em}
.ss-cores{display:flex;gap:.34em}
.ss-cores i{font:600 .7em Georgia,serif;font-style:normal;width:2.35em;height:2.35em;display:grid;place-items:center;border:1px solid #ffffff2e;border-radius:50%;color:#ffffff66;background:#070b13a6;transition:all .5s}
.ss-cores i.on{color:#0b0a10;background:var(--c);border-color:#fff8;box-shadow:0 0 14px var(--c)}
.ss-cores i.lost{border-color:#ff5a3c;color:#ff8b6c;animation:ss-blink .7s infinite alternate}
.ss-cores i.held{border-color:var(--c);color:var(--c);box-shadow:0 0 10px var(--c)}
.ss-life{display:flex;gap:.28em}.ss-life i{width:1.5em;height:.34em;background:#d7ab6b;box-shadow:0 0 6px #ff9b3c88;transition:.3s}.ss-life i.off{background:#ffffff26;box-shadow:none}
.ss-map{width:clamp(84px,9.4vw,128px);aspect-ratio:1;opacity:.92;filter:drop-shadow(0 1px 5px #000)}
.ss-help{position:absolute;bottom:max(4%,env(safe-area-inset-bottom));left:50%;transform:translateX(-50%);max-width:94%;width:max-content;padding:.62em 2.8em;text-align:center;color:#ffe6b5;font-size:.95em;background:linear-gradient(90deg,transparent,#060b12d6 16%,#060b12d6 84%,transparent);border-bottom:1px solid #ffffff26;transition:border-color .2s}
.ss-help.hot{border-color:#73efff;color:#fff}
.ss-help kbd{font:600 .92em 'Segoe UI',system-ui,sans-serif;color:#fff;border:1px solid #ffe0a466;border-bottom-width:2px;border-radius:4px;padding:.04em .5em;margin:0 .18em;background:#1a2030}
.ss-hints{position:absolute;left:2.6%;bottom:4%;font-size:.74em;line-height:1.95;color:#e9d8b8c4;text-shadow:0 1px 3px #000,0 0 8px #000;pointer-events:none}.ss-hints kbd{display:inline-block;min-width:4.6em;margin-right:.7em;padding:0 .5em;text-align:center;font:600 .95em/1.55 'Segoe UI',system-ui,sans-serif;color:#fff3da;border:1px solid #ffe0a43d;border-radius:4px;background:#070c1699}
.ss-ban{position:absolute;left:50%;top:12.5%;transform:translateX(-50%);font:600 .82em Georgia,serif;letter-spacing:.17em;text-shadow:1px 2px 4px #000;white-space:nowrap}
.ss-risk{position:absolute;left:50%;top:16.6%;transform:translateX(-50%);width:min(30vw,240px);height:3px;background:#ffffff1f}.ss-risk i{display:block;height:100%;background:linear-gradient(90deg,#ffd28a,#ff5a34);width:0}
.ss-pick{position:absolute;left:50%;bottom:17%;transform:translateX(-50%);width:min(88vw,480px);background:linear-gradient(90deg,transparent,#080d12ec 14%,#080d12ec 86%,transparent);padding:18px 42px 24px;text-align:center;font:15px Georgia,serif;letter-spacing:.08em;color:#f8dcaa}
.ss-track{margin-top:16px;position:relative;height:24px;border-block:1px solid #be965d88;background:repeating-linear-gradient(90deg,#b3ae9744 0 1px,transparent 1px 5%)}
.ss-track b,.ss-track i{position:absolute;inset-block:0;width:23%;background:#dea04a8f;border-inline:1px solid #ffe0a4}.ss-track b.ok{background:#97d8b6dd}
.ss-track i{width:3px;inset-block:-6px;background:#fff;box-shadow:0 0 9px #fff;border:0}
.ss-ring{position:absolute;left:50%;top:50%;width:min(30vh,240px);aspect-ratio:1;transform:translate(-50%,-50%);pointer-events:none}
.ss-ring i{position:absolute;inset:36%;border:2px solid #ffe0a4;border-radius:50%;box-shadow:0 0 14px #ffb45c}
.ss-ring b{position:absolute;inset:0;border:2px solid #fff;border-radius:50%}
.ss-pull{position:absolute;left:50%;bottom:22%;transform:translateX(-50%);width:min(60vw,320px);height:6px;background:#ffffff22}.ss-pull i{display:block;height:100%;width:0;background:#c58cff;box-shadow:0 0 14px #b06cff}
.ss-bell{position:absolute;right:max(2.6%,env(safe-area-inset-right));top:calc(max(3.4%,env(safe-area-inset-top)) + clamp(150px,18vw,230px));width:clamp(140px,17vw,256px);aspect-ratio:16/9;border:1px solid #ffb27a;box-shadow:0 0 0 3px #0a0c14cc,0 0 26px #ff6a3c66}
.ss-bell p{position:absolute;left:0;right:0;top:100%;margin:.5em 0 0;font:italic .84em Georgia,serif;text-align:right;text-shadow:0 1px 4px #000;color:#ffd0a8}
.ss-bell.bare{aspect-ratio:auto;height:0;border:0;box-shadow:none}
.ss-bar{position:absolute;left:0;right:0;height:0;background:#000;transition:height .5s;pointer-events:none}.ss-bar.a{top:0}.ss-bar.b{bottom:0}.ss.cut .ss-bar{height:9.5%}
.ss-cap{position:absolute;left:50%;bottom:12.5%;transform:translateX(-50%);width:min(88%,820px);text-align:center;font-size:clamp(16px,1.75vw,25px);line-height:1.42;text-shadow:0 2px 6px #000,0 0 22px #000}
.ss-cap small{display:block;font:600 .56em 'Segoe UI',system-ui;letter-spacing:.2em;text-transform:uppercase;color:#ffc676;margin-bottom:.3em}
.ss-card{position:absolute;left:0;right:0;top:36%;text-align:center;text-shadow:0 3px 24px #000}.ss-card h2{font-weight:400;font-size:clamp(32px,6vw,84px);letter-spacing:-.02em;line-height:1;margin:.1em 0}.ss-card p{margin:.6em 1em;color:#ffc676;letter-spacing:.2em;font-size:.86em;text-transform:uppercase}
.ss-skip{position:absolute;right:2.6%;bottom:2.4%;font-size:.8em;color:#fff9;background:none;border:0;cursor:pointer;font-family:inherit;padding:.5em}
.ss-down{position:absolute;inset:0;display:grid;place-content:center;text-align:center;background:radial-gradient(ellipse,transparent,#12040688);text-shadow:0 2px 16px #000}.ss-down h2{font-weight:400;font-size:clamp(26px,3.8vw,54px);margin:0}.ss-down p{color:#ffd9b0;margin:.8em}
.ss-panel{position:absolute;inset:0;padding:5% 6%;overflow:auto;display:flex;align-items:flex-start;justify-content:center;flex-direction:column;background:linear-gradient(90deg,rgba(5,7,20,.95),rgba(7,10,28,.72) 32%,transparent 70%);touch-action:pan-y}
.ss-panel h1{font-weight:400;font-size:clamp(40px,min(7.4vw,14vh),118px);line-height:.92;letter-spacing:-.04em;margin:.16em 0 .22em;color:#fff4d8;text-shadow:0 3px 20px #0a0c23}
.ss-panel .kick{color:#ffc676;font-size:.76em;letter-spacing:.25em;text-transform:uppercase;margin:0}
.ss-panel .copy{max-width:min(27em,56%);line-height:1.6;margin:0 0 1.2em;text-shadow:0 2px 5px #000}
.ss-row{display:flex;flex-wrap:wrap;gap:.7em;max-width:640px}
.ss button.go{border:1px solid #ffdc9e;border-radius:4px;font:700 .92em 'Segoe UI',system-ui,sans-serif;background:#d5ad72;color:#21172b;cursor:pointer;padding:.85em 1.7em;letter-spacing:.03em}
.ss button.go:hover,.ss button.go:focus-visible{background:#fff0bc;outline:2px solid #fff6}
.ss button.alt{background:#0b1020b8;color:#ffe9c4;border-color:#ffdc9e55}.ss button.alt:hover,.ss button.alt:focus-visible{background:#25304a;outline:2px solid #ffdc9e66}
.ss button.go:disabled{opacity:.5;cursor:default}
.ss-opts{display:grid;grid-template-columns:auto minmax(150px,250px);gap:.55em 1.6em;align-items:center;margin:0 0 1.3em}.ss-opts label{color:#e9d8b8}
.ss-opts select,.ss-opts input[type=range]{width:100%;accent-color:#d5ad72;background:#0d1322;color:#fff3da;border:1px solid #ffdc9e44;border-radius:4px;padding:.35em;font:inherit}
.ss-keys{columns:2;column-gap:2.4em;max-width:600px;margin:0 0 1.2em;padding:0;list-style:none;font-size:.9em}.ss-keys li{break-inside:avoid;padding:.2em 0;color:#d8cbb2}.ss-keys b{color:#ffdc97;font-weight:600;display:inline-block;min-width:5.6em}
.ss-credits{columns:1;max-width:760px;font-size:.84em}.ss-credits a{color:#ffdc97;font-weight:600}
.ss-board{border-collapse:collapse;margin:0 0 1.2em;font-variant-numeric:tabular-nums}.ss-board td,.ss-board th{padding:.28em 1.3em .28em 0;text-align:left;font-weight:400}.ss-board th{color:#ffc676;font-size:.76em;letter-spacing:.12em;text-transform:uppercase}.ss-board tr.me td{color:#ffdc97}
.ss-load{position:absolute;inset:0;display:grid;place-content:center;gap:1.2em;text-align:center;background:#05080f;transition:opacity .8s;z-index:5}.ss-load.off{opacity:0;pointer-events:none}.ss-load h1{font:400 clamp(30px,5vw,64px)/1 Georgia,serif;margin:0;letter-spacing:-.03em}.ss-load div{width:220px;height:2px;background:#ffffff22;margin:auto}.ss-load i{display:block;height:100%;width:0;background:#d5ad72;transition:width .3s}
.ss-touch{display:none}.ss-touch.on{display:block}
.ss-touch button{position:absolute;border-radius:50%;border:1px solid #ffe0a455;background:#0a0f1a80;color:#ffe6b5;font:600 13px 'Segoe UI',system-ui;width:62px;height:62px;touch-action:none;padding:0}.ss-touch button.on{background:#d5ad72;color:#21172b}
.t-e{right:calc(24px + env(safe-area-inset-right));bottom:104px;width:78px!important;height:78px!important;font-size:22px!important}.t-s{right:calc(112px + env(safe-area-inset-right));bottom:72px}.t-j{right:calc(24px + env(safe-area-inset-right));bottom:26px}.t-c{right:calc(186px + env(safe-area-inset-right));bottom:26px}.t-f{right:calc(112px + env(safe-area-inset-right));bottom:148px}.t-p{left:calc(18px + env(safe-area-inset-left));bottom:18px;width:44px!important;height:44px!important}
.ss-stick{position:absolute;left:92px;top:calc(100% - 100px);width:112px;height:112px;margin:-56px;border:1px solid #ffe0a440;border-radius:50%;opacity:.45;pointer-events:none}.ss-stick i{position:absolute;inset:32px;border-radius:50%;background:#ffe0a466}
.ss.touch .ss-help{bottom:auto;top:23%;max-width:70%}.ss.touch .ss-pick{bottom:38%}
@keyframes ss-blink{to{opacity:.35}}
@media (max-width:760px){.ss-panel .copy{max-width:100%}.ss-panel{background:linear-gradient(180deg,rgba(5,7,20,.9),rgba(7,10,28,.66))}.ss-keys{columns:1}.ss-obj{max-width:58%}}
@media (max-height:520px){.ss-hints{display:none}.ss-panel{justify-content:flex-start}.ss-map{width:78px}}
@media (prefers-reduced-motion:reduce){.ss *{transition:none!important;animation:none!important}}
`;
