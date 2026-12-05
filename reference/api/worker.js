// Worker: idles, or with BATCH_MB > 0 holds that many MB on purpose (to reach the memory limit).
const mb = Number(process.env.BATCH_MB || 0);
const held = [];
console.log(`[worker] started, batch ${mb} MB`);
let done = 0;
const timer = setInterval(() => {
  if (done < mb) {
    held.push(Buffer.alloc(16 * 1024 * 1024, 1));
    done += 16;
    console.log(`[worker] batch ${done}/${mb} MB`);
  }
}, 500);
process.on('SIGTERM', () => {
  clearInterval(timer);
  process.exit(0);
});
