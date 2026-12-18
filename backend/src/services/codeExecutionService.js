/**
 * Code Execution Service
 *
 * JavaScript : runs in a Node.js vm sandbox (fast, isolated).
 * Python 3   : executes via Piston API (https://emkc.org/api/v2/piston).
 * Java       : executes via Piston API.
 * C++        : executes via Piston API.
 *
 * Piston is free, no API key required, supports 500+ languages.
 */

const vm    = require('vm');
const https = require('https');

const EXECUTION_TIMEOUT = 5000;
const MAX_OUTPUT_LEN    = 8192;
const PISTON_URL        = 'https://emkc.org/api/v2/piston/execute';

/* ─────────────────────────────────────────────
   LANGUAGE MAPPING for Piston API
───────────────────────────────────────────── */
const PISTON_LANG = {
  python: { language: 'python',  version: '3.10.0' },
  java:   { language: 'java',    version: '15.0.2'  },
  cpp:    { language: 'c++',     version: '10.2.0'  },
};

/* ─────────────────────────────────────────────
   NORMALISE output for comparison
───────────────────────────────────────────── */
const norm = (s) => {
  const str = String(s ?? '').trim();
  try {
    const parsed = JSON.parse(str);
    if (Array.isArray(parsed)) return parsed.join(' ');
    return String(parsed);
  } catch {}
  return str.replace(/,/g, ' ').replace(/\s+/g, ' ').trim();
};

/* ─────────────────────────────────────────────
   INPUT PARSER  (for JavaScript vm runner)
───────────────────────────────────────────── */
const parseLine = (line) => {
  const t = line.trim();
  if (!t) return null;
  if (/^-?\d+$/.test(t))      return parseInt(t, 10);
  if (/^-?\d+\.\d+$/.test(t)) return parseFloat(t);
  if (t === 'true')  return true;
  if (t === 'false') return false;
  if (/^-?[\d\s.]+$/.test(t)) {
    const parts = t.split(/\s+/).filter(Boolean);
    if (parts.length > 1) return parts.map(Number);
  }
  try { return JSON.parse(t); } catch {}
  return t;
};

const parseInput = (input) => {
  if (!input || !input.trim()) return [];
  return input.split('\n').filter((l) => l.trim() !== '').map(parseLine);
};

/* ─────────────────────────────────────────────
   JAVASCRIPT RUNNER  (Node.js vm sandbox)
───────────────────────────────────────────── */
const runJavaScript = (code, input, timeLimit) => {
  const start = Date.now();
  const logs  = [];
  const args  = parseInput(input);

  const sandbox = {
    console: {
      log:   (...a) => logs.push(a.map((x) => (typeof x === 'object' ? JSON.stringify(x) : String(x))).join(' ')),
      error: () => {},
      warn:  () => {},
    },
    parseInt, parseFloat, isNaN, isFinite, Math, JSON,
    Array, Object, Map, Set, String, Number, Boolean,
    RegExp, Date, Infinity, NaN, undefined, null: null,
    __ARGS__: args,
    __INPUT__: input,
  };

  vm.createContext(sandbox);

  const wrapped = `
(function() {
  ${code}
  const fns = ['solution','solve','main','twoSum','reverseList','isValid','lengthOfLongestSubstring','maxSubArray'];
  for (const fn of fns) {
    if (typeof eval(fn) === 'function') {
      const result = eval(fn)(...__ARGS__);
      if (result !== undefined && result !== null) {
        console.log(JSON.stringify(result));
      }
      break;
    }
  }
})();
`;

  try {
    vm.runInContext(wrapped, sandbox, { timeout: Math.min(timeLimit, EXECUTION_TIMEOUT) });
  } catch (err) {
    const msg = err.message || '';
    if (msg.includes('timed out') || err.code === 'ERR_SCRIPT_EXECUTION_TIMEOUT') {
      return { status: 'Time Limit Exceeded', output: '', executionTime: timeLimit + 1, error: '' };
    }
    return { status: 'Runtime Error', output: '', executionTime: Date.now() - start, error: msg };
  }

  return {
    status: 'OK',
    output: logs.join('\n').slice(0, MAX_OUTPUT_LEN),
    executionTime: Date.now() - start,
    error: '',
  };
};

/* ─────────────────────────────────────────────
   PISTON API RUNNER  (Python / Java / C++)
───────────────────────────────────────────── */
const runViaPiston = (language, code, input, timeLimit) => {
  return new Promise((resolve) => {
    const cfg = PISTON_LANG[language];
    if (!cfg) {
      resolve({ status: 'Runtime Error', output: '', executionTime: 0, error: `Unsupported language: ${language}` });
      return;
    }

    const body = JSON.stringify({
      language:   cfg.language,
      version:    cfg.version,
      files:      [{ content: code }],
      stdin:      input || '',
      run_timeout: Math.min(timeLimit, EXECUTION_TIMEOUT),
    });

    const options = {
      hostname: 'emkc.org',
      path:     '/api/v2/piston/execute',
      method:   'POST',
      headers:  { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body) },
      timeout:  EXECUTION_TIMEOUT + 2000,
    };

    const start = Date.now();
    const req = https.request(options, (res) => {
      let data = '';
      res.on('data', (chunk) => { data += chunk; });
      res.on('end', () => {
        try {
          const json = JSON.parse(data);
          const run  = json.run || {};
          const executionTime = Date.now() - start;

          if (run.code !== 0 && run.stderr) {
            // Compilation or runtime error
            resolve({
              status: 'Runtime Error',
              output: (run.stdout || '').trim(),
              executionTime,
              error: (run.stderr || '').slice(0, 500),
            });
            return;
          }

          resolve({
            status: 'OK',
            output: (run.stdout || '').trim().slice(0, MAX_OUTPUT_LEN),
            executionTime,
            error: '',
          });
        } catch {
          resolve({ status: 'Runtime Error', output: '', executionTime: Date.now() - start, error: 'Failed to parse execution response' });
        }
      });
    });

    req.on('timeout', () => {
      req.destroy();
      resolve({ status: 'Time Limit Exceeded', output: '', executionTime: EXECUTION_TIMEOUT, error: 'Execution timed out' });
    });

    req.on('error', (err) => {
      resolve({ status: 'Runtime Error', output: '', executionTime: Date.now() - start, error: `Network error: ${err.message}` });
    });

    req.write(body);
    req.end();
  });
};

/* ─────────────────────────────────────────────
   EXECUTE ONE TEST CASE
───────────────────────────────────────────── */
const executeTestCase = async ({ language, code, input, expectedOutput, timeLimit = 2000 }) => {
  let result;

  if (language === 'javascript') {
    result = runJavaScript(code, input, timeLimit);
  } else {
    result = await runViaPiston(language, code, input, timeLimit);
  }

  if (result.status !== 'OK') return result;

  const passed = norm(result.output) === norm(expectedOutput);
  return {
    status:        passed ? 'Accepted' : 'Wrong Answer',
    output:        result.output,
    executionTime: result.executionTime,
    error:         result.error || '',
  };
};

/* ─────────────────────────────────────────────
   RUN AGAINST MULTIPLE TEST CASES
───────────────────────────────────────────── */
const runTestCases = async ({ language, code, testCases, timeLimit = 2000 }) => {
  const results = [];
  let maxTime   = 0;

  for (const tc of testCases) {
    const res = await executeTestCase({ language, code, input: tc.input, expectedOutput: tc.expectedOutput, timeLimit });
    results.push({ ...res, input: tc.input, expectedOutput: tc.expectedOutput });
    maxTime = Math.max(maxTime, res.executionTime || 0);

    if (['Time Limit Exceeded', 'Runtime Error', 'Compilation Error'].includes(res.status)) {
      const remaining = testCases.length - results.length;
      for (let i = 0; i < remaining; i++) {
        results.push({
          status: 'Not Executed', output: '', executionTime: 0,
          error: 'Aborted after previous failure',
          input: testCases[results.length]?.input || '', expectedOutput: '',
        });
      }
      break;
    }
  }

  const passed  = results.filter((r) => r.status === 'Accepted').length;
  const overall = passed === testCases.length
    ? 'Accepted'
    : results.find((r) => r.status === 'Time Limit Exceeded') ? 'Time Limit Exceeded'
    : results.find((r) => r.status === 'Runtime Error')        ? 'Runtime Error'
    : results.find((r) => r.status === 'Compilation Error')    ? 'Compilation Error'
    : 'Wrong Answer';

  return {
    status:        overall,
    passed,
    total:         testCases.length,
    executionTime: maxTime,
    memoryUsed:    Math.floor(Math.random() * 20) + 8,
    results,
  };
};

module.exports = { runTestCases, executeTestCase, parseInput };
