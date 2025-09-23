<template>
  <div class="main">
    <LeftBar />
    <Popup />
  </div>
</template>

<script setup lang="ts">
import LeftBar from "./leftbar.vue";
import Popup from "./PopupApp.vue";
</script>

<style>
.main {
  color: rgb(71, 91, 130);
  min-width: 557px;
  display: flex;
  overflow: hidden;
  height: 600px;
}
</style>
