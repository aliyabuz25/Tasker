<?php
error_reporting(E_ALL & ~E_DEPRECATED & ~E_USER_DEPRECATED);
ini_set('display_errors', '0');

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
