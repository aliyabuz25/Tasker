<?php
function adminer_object() {
  class AdminerEvoSQLite extends Adminer {
    function name() {
      return 'AdminerEvo — Tasker SQLite';
    }
    function login($login, $password) {
      return true;
    }
  }
  return new AdminerEvoSQLite;
}
include './adminer.php';
