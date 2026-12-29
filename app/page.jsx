import fs from "node:fs";
import path from "node:path";
import CourseBoot from "./course-boot";

/* The course markup is the original index.html body, kept byte-for-byte in
   app/course-markup.html so every element id and class the course code uses
   stays the same. It is rendered as-is; the course modules drive it on the client. */
const markup = fs.readFileSync(path.join(process.cwd(), "app", "course-markup.html"), "utf8");

export default function Page() {
  return (
    <>
      <div id="course-root" style={{ display: "contents" }} dangerouslySetInnerHTML={{ __html: markup }} />
      <CourseBoot />
    </>
  );
}
