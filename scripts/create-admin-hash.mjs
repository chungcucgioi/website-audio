#!/usr/bin/env node
// Run locally in the owner's private terminal. Never send passwords or this
// script's resulting hash to chat, source control, or a shared build log.
import { pbkdf2, randomBytes } from "node:crypto";
import { createInterface } from "node:readline/promises";
import { Writable } from "node:stream";
import { promisify } from "node:util";

const deriveKey = promisify(pbkdf2);
const secretName = "NGHE_BOOTSTRAP_ADMIN_PASSWORD_HASH";

async function main() {
  if (process.argv.length !== 2) {
    throw new Error("Không truyền mật khẩu hoặc tham số trên dòng lệnh. Chạy: node scripts/create-admin-hash.mjs");
  }
  if (!process.stdin.isTTY || !process.stdout.isTTY || !process.stderr.isTTY) {
    throw new Error("Cần chạy trong terminal riêng, có tương tác. Không dùng pipe, chuyển hướng đầu ra hoặc nhật ký CI.");
  }

  process.stdout.write(
    "Tạo mật khẩu quản trị ban đầu cho website Nghe Audio mới.\n" +
    "Chọn mật khẩu riêng dài 12–128 ký tự; nên dùng cụm mật khẩu dài, khó đoán.\n" +
    "Mật khẩu và phần xác nhận sẽ không hiển thị khi nhập.\n" +
    `Kết quả chỉ dùng cho secret ${secretName} trong cài đặt Sites.\n` +
    "Không dán mật khẩu hoặc kết quả vào chat, mã nguồn hay tệp chia sẻ.\n\n",
  );

  // Readline handles Unicode and terminal editing, while all echoed characters,
  // including pasted text and escape sequences, are discarded by this stream.
  const mutedOutput = new Writable({ write(_chunk, _encoding, callback) { callback(); } });
  const terminal = createInterface({
    input: process.stdin,
    output: mutedOutput,
    terminal: true,
    historySize: 0,
  });
  const controller = new AbortController();
  const cancel = () => controller.abort();
  terminal.on("SIGINT", cancel);
  terminal.on("close", cancel);
  process.once("SIGINT", cancel);
  process.once("SIGTERM", cancel);

  let password = "";
  let confirmation = "";
  let passwordBytes;
  let derived;
  async function readHidden(prompt) {
    process.stdout.write(prompt);
    try {
      return await terminal.question("", { signal: controller.signal });
    } finally {
      process.stdout.write("\n");
    }
  }

  try {
    password = await readHidden("Mật khẩu mới: ");
    // The application uses JavaScript string length for its password limits.
    if (password.length < 12 || password.length > 128 || !password.trim()) {
      throw new Error("Mật khẩu cần có từ 12 đến 128 ký tự và không chỉ gồm khoảng trắng.");
    }
    confirmation = await readHidden("Nhập lại mật khẩu: ");
    if (password !== confirmation) {
      throw new Error("Hai lần nhập không khớp. Chưa tạo mã băm; hãy chạy lại.");
    }
    if (controller.signal.aborted) throw new Error("Đã hủy; chưa xuất mã băm.");

    const salt = randomBytes(16);
    passwordBytes = Buffer.from(password, "utf8");
    derived = await deriveKey(passwordBytes, salt, 100_000, 32, "sha256");
    if (controller.signal.aborted) throw new Error("Đã hủy; chưa xuất mã băm.");
    process.stdout.write(
      `\nSao chép dòng dưới vào secret ${secretName}:\n` +
      `${salt.toString("hex")}:${derived.toString("hex")}\n\n` +
      "Chỉ lưu trong cài đặt secrets của website mới. Không gửi vào chat hoặc commit vào Git.\n",
    );
  } finally {
    password = "";
    confirmation = "";
    passwordBytes?.fill(0);
    derived?.fill(0);
    terminal.off("SIGINT", cancel);
    terminal.off("close", cancel);
    process.off("SIGINT", cancel);
    process.off("SIGTERM", cancel);
    terminal.close();
    mutedOutput.end();
  }
}

main().catch((error) => {
  process.stderr.write(`${error?.name === "AbortError" ? "Đã hủy; chưa xuất mã băm." : error.message}\n`);
  process.exitCode = 1;
});
