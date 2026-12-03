// A tar archive of some files, in the ustar format, for the page to give away:
// the browser has no way to make one, and a library for forty lines of header
// is more than the page needs. Pure: the files and a time in, bytes out.
//
// An archive is a 512-byte header for each file, then its bytes, padded with
// zeros to a multiple of 512, and at the end two blocks of zeros. The header
// holds numbers as octal digits in ASCII, each field ended by a NUL, and a
// checksum that is the sum of the header's bytes with its own field read as
// spaces. A path is in the name field, 100 bytes; what is longer is split at a
// slash, the directories into the prefix field (155 bytes) and the rest into
// the name, and a path that does not fit either way is refused. There are no
// entries for directories: tar makes the ones a file stands in as it unpacks.

const BLOCK = 512;

const text = new TextEncoder();

// Where each field of the header is: its offset and its size.
const NAME = [0, 100] as const;
const MODE = [100, 8] as const;
const UID = [108, 8] as const;
const GID = [116, 8] as const;
const SIZE = [124, 12] as const;
const MTIME = [136, 12] as const;
const SUM = [148, 8] as const;
const TYPE = 156;
const MAGIC = [257, 6] as const;
const VERSION = [263, 2] as const;
const PREFIX = [345, 155] as const;

// What a file may be: read and written by its owner and read by the rest, or
// run too, which a file that begins with a line naming its interpreter (#!)
// has to be to be run.
const FILE = 0o644;
const PROGRAM = 0o755;

type Field = readonly [at: number, size: number];

// A number as octal digits, as many as the field has room for but one, which is
// the NUL that ends it.
function octal(value: number, [, size]: Field, what: string): Uint8Array {
  const digits = Math.floor(value).toString(8);
  if (!Number.isFinite(value) || value < 0 || digits.length > size - 1) throw new RangeError(`tar: ${what} ${value} does not fit a header`);
  return text.encode(digits.padStart(size - 1, "0"));
}

// A path as the name and the prefix of a header.
function split(path: string): { name: Uint8Array; prefix: Uint8Array } {
  const whole = text.encode(path);
  if (whole.length === 0) throw new RangeError("tar: a file has no name");
  if (whole.length <= NAME[1]) return { name: whole, prefix: new Uint8Array(0) };
  for (let slash = path.indexOf("/"); slash >= 0; slash = path.indexOf("/", slash + 1)) {
    const prefix = text.encode(path.slice(0, slash));
    const name = text.encode(path.slice(slash + 1));
    if (name.length <= NAME[1] && prefix.length <= PREFIX[1]) return { name, prefix };
  }
  throw new RangeError(`tar: the path ${path} is too long for a header`);
}

function header(path: string, bytes: Uint8Array, mtime: number): Uint8Array<ArrayBuffer> {
  const block = new Uint8Array(BLOCK);
  const put = ([at]: Field, value: Uint8Array) => block.set(value, at);
  const { name, prefix } = split(path);
  put(NAME, name);
  put(MODE, octal(bytes[0] === 0x23 && bytes[1] === 0x21 ? PROGRAM : FILE, MODE, "a mode"));
  put(UID, octal(0, UID, "an owner"));
  put(GID, octal(0, GID, "a group"));
  put(SIZE, octal(bytes.length, SIZE, "a size"));
  put(MTIME, octal(mtime, MTIME, "a time"));
  // A plain file.
  block[TYPE] = 0x30;
  put(MAGIC, text.encode("ustar"));
  put(VERSION, text.encode("00"));
  put(PREFIX, prefix);
  // The checksum is of the header with its own field blank, as spaces; it is
  // written as six digits, a NUL and a space.
  block.fill(0x20, SUM[0], SUM[0] + SUM[1]);
  const sum = block.reduce((total, byte) => total + byte, 0);
  block.set(text.encode(sum.toString(8).padStart(6, "0")), SUM[0]);
  block[SUM[0] + 6] = 0;
  return block;
}

// The archive of the files, a path to each one's text, in the order given. They
// are stamped with `mtime`, in seconds since 1970: the page gives its clock, so
// that the same files and time make the same bytes.
export function tar(files: Record<string, string>, mtime: number): Uint8Array<ArrayBuffer> {
  const parts: Uint8Array[] = [];
  let length = 0;
  for (const [path, content] of Object.entries(files)) {
    const bytes = text.encode(content);
    const padded = new Uint8Array(Math.ceil(bytes.length / BLOCK) * BLOCK);
    padded.set(bytes);
    parts.push(header(path, bytes, mtime), padded);
    length += BLOCK + padded.length;
  }
  const out = new Uint8Array(length + 2 * BLOCK);
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
}
