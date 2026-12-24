cmake_minimum_required(VERSION 3.22.1)
project(vtplame C)

file(GLOB LAME_SOURCES lame/*.c)
add_library(vtplame SHARED vtplame.c ${LAME_SOURCES})
target_include_directories(vtplame PRIVATE lame)
target_compile_definitions(vtplame PRIVATE STDC_HEADERS HAVE_STDINT_H HAVE_LIMITS_H HAVE_ERRNO_H
        HAVE_STRING_H HAVE_STDLIB_H PACKAGE="lame" VERSION="3.100" ieee754_float32_t=float)
target_compile_options(vtplame PRIVATE -w -ffast-math -fvisibility=hidden)
target_link_options(vtplame PRIVATE -Wl,-z,max-page-size=16384 -Wl,--gc-sections)
target_link_libraries(vtplame m)
