/* Neutral-path forwarding shim for the demo toolchain.
 * Forwards all arguments to the real gcc and returns its exit code. */
#include <windows.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

int main(int argc, char **argv) {
    const char *real = "D:\\Tools\\MinGW\\llvm-mingw-20260224-ucrt-x86_64\\llvm-mingw-20260224-ucrt-x86_64\\bin\\gcc.exe";
    size_t len = strlen(real) + 3;
    for (int i = 1; i < argc; i++) len += strlen(argv[i]) + 4;
    char *cmd = (char *)malloc(len);
    if (!cmd) return 2;
    strcpy(cmd, "\"");
    strcat(cmd, real);
    strcat(cmd, "\"");
    for (int i = 1; i < argc; i++) {
        strcat(cmd, " \"");
        strcat(cmd, argv[i]);
        strcat(cmd, "\"");
    }
    STARTUPINFOA si; PROCESS_INFORMATION pi;
    ZeroMemory(&si, sizeof(si)); si.cb = sizeof(si);
    ZeroMemory(&pi, sizeof(pi));
    if (!CreateProcessA(NULL, cmd, NULL, NULL, FALSE, 0, NULL, NULL, &si, &pi)) {
        fprintf(stderr, "shim: failed to launch real compiler\n");
        return 3;
    }
    WaitForSingleObject(pi.hProcess, INFINITE);
    DWORD code = 1;
    GetExitCodeProcess(pi.hProcess, &code);
    CloseHandle(pi.hThread); CloseHandle(pi.hProcess);
    free(cmd);
    return (int)code;
}
