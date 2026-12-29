"use client";
import { useEffect } from "react";

let booted = false;

/* Starts the course once the markup is in the page. */
export default function CourseBoot() {
  useEffect(() => {
    if (booted) return;
    booted = true;
    import("../src/main.js");
  }, []);
  return null;
}
