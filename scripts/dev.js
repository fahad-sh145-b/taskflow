const { spawn } = require('child_process');
const path = require('path');

const rootDir = path.resolve(__dirname, '..');
const backendModules = path.join(rootDir, 'backend', 'node_modules');
const frontendDir = path.join(rootDir, 'frontend');
const frontendModules = path.join(frontendDir, 'node_modules');

const nodemonBin = path.join(backendModules, 'nodemon', 'bin', 'nodemon.js');
const viteBin = path.join(frontendModules, 'vite', 'bin', 'vite.js');

const children = [];
let shuttingDown = false;

function shutdown(exitCode = 0) {
    if (shuttingDown) return;
    shuttingDown = true;
    for (const child of children) {
        if (!child.killed) {
            child.kill('SIGTERM');
        }
    }
    process.exit(exitCode);
}

// Rebuild frontend/dist automatically on changes without wiping existing build mid-rebuild
const viteWatch = spawn(process.execPath, [viteBin, 'build', '--watch', '--no-emptyOutDir'], {
    cwd: frontendDir,
    stdio: 'inherit'
});
children.push(viteWatch);

// Run unified Express server with nodemon from repository root
const nodemonProc = spawn(process.execPath, [nodemonBin, 'server.js'], {
    cwd: rootDir,
    stdio: 'inherit'
});
children.push(nodemonProc);

for (const child of children) {
    child.on('exit', (code) => {
        if (!shuttingDown) {
            shutdown(code ?? 0);
        }
    });
}

process.on('SIGINT', () => shutdown(0));
process.on('SIGTERM', () => shutdown(0));
