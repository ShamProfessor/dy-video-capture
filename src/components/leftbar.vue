<template>
  <div class="jbOnOt">
    <div class="user">
      <div class="ilqQIi">
        <div class="avatar_outer">
          <div class="avatar unLogin"></div>
        </div>
      </div>
    </div>
    <div class="nav_outer">
      <nav>
        <span class="nav_item check_word_list">
          <icon-gift /> <span class="info">抖音挖掘</span>
        </span>
      </nav>
    </div>
  </div>
</template>

<style>
.jbOnOt {
  display: flex;
  flex-shrink: 0;
  flex-direction: column;
  width: 135px;
  padding: 0px 12px;
  background-size: 100% 100%;
  background-image: url("/assets/background-sidebar.png");
}

.user {
  height: 156px;
}

.ilqQIi {
  height: 100%;
  display: flex;
  -webkit-box-pack: center;
  justify-content: center;
  flex-direction: column;
  -webkit-box-align: center;
  align-items: center;
  gap: 18px;
}

.avatar_outer {
  height: 51px;
  width: 51px;

  background-image: url("/assets/48.png");
  background-size: 100% 100%;
}

.nav_outer {
  -webkit-box-flex: 1;
  flex-grow: 1;
  border-style: solid;
  border-color: rgba(203, 216, 242, 0.28);
  border-image: initial;
  border-width: 1px 0px;
}

nav {
  display: flex;
  flex-direction: column;
  gap: 16px;
  margin-top: 28px;
}

.nav_item {
  display: flex;
  gap: 6px;
  cursor: pointer;
  transition: all 0.5s ease 0s;
}
.info {
  font-size: 15px;
}
</style>
