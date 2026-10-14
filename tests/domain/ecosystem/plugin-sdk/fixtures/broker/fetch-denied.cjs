async function tryFetch() {
  try {
    await fetch('http://127.0.0.1:9/ping');
    return 'leaked';
  } catch (err) {
    return 'denied:' + err.message;
  }
}

module.exports = { tryFetch };
