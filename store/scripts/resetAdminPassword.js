const dotenv = require("dotenv");
const path = require("path");
const bcrypt = require("bcryptjs");
const mongoose = require("mongoose");

dotenv.config({ path: path.join(__dirname, "..", "config.env") });
require("../db/config");
require("../db/user");

const UserModel = mongoose.model("users");

async function resetAdminPassword(newPassword) {
  const hash = await bcrypt.hash(newPassword, 10);
  const result = await UserModel.updateOne(
    { name: "admin" },
    { $set: { password: hash } }
  );
  if (result.matchedCount === 0) {
    const admin = await UserModel.create({
      name: "admin",
      email: "admin@example.com",
      password: hash,
      cart: [],
      buy: [],
    });
    console.log("Admin user created. Login: admin /", newPassword);
  } else {
    console.log("Admin password reset. Login: admin /", newPassword);
  }
  process.exit(0);
}

const pwd = process.argv[2] || "admin123";
resetAdminPassword(pwd).catch((err) => {
  console.error(err);
  process.exit(1);
});
