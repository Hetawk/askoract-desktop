# Portable CPU baseline for the bundled whisper.cpp / ggml build.
#
# whisper.cpp's ggml defaults to GGML_NATIVE=ON, which adds -march=native on the
# build machine. Build hosts (e.g. CI runners) may support AVX-512, so the
# produced Windows exe can contain AVX-512 instructions and crash with
# 0xC000001D (illegal instruction) on consumer CPUs whose AVX-512 is fused off
# (for example the 12th-gen Intel Core i5-12500H).
#
# Force a portable baseline instead: ggml keeps its AVX2/FMA kernels but never
# uses -march=native, so the binary runs on any AVX2-capable x86-64 CPU.
set(GGML_NATIVE OFF CACHE BOOL "ggml: optimize the build for the current system" FORCE)

# MSVC's /Zi debug-info path writes the command line into a PDB and can fail
# with D8050 ("cannot execute c1.dll") inside restricted/sandboxed build
# environments. CMake's compiler probes use the DEBUG flag set even when
# CMAKE_BUILD_TYPE=Release, so keep those probes free of /Zi. Release builds
# still use CMAKE_C_FLAGS_RELEASE / CMAKE_CXX_FLAGS_RELEASE unchanged.
set(CMAKE_C_FLAGS_DEBUG "" CACHE STRING "portable: no debug PDB in probes" FORCE)
set(CMAKE_CXX_FLAGS_DEBUG "" CACHE STRING "portable: no debug PDB in probes" FORCE)
set(CMAKE_MSVC_RUNTIME_LIBRARY "MultiThreadedDLL" CACHE STRING "portable: release CRT" FORCE)