export default {
  paths: ["features/**/*.feature"],
  import: ["features/support/**/*.mjs", "features/steps/**/*.mjs"],
  format: ["summary", "html:reports/morkrum.html"],
};
