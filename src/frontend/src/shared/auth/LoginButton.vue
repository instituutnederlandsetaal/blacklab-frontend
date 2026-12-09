<template>
	<SelectPicker
		v-if="canLogin || displayName"
		class="username"
		data-class="btn-navbar"
		data-width="auto"
		data-menu-width="auto"
		right
		hideEmpty
		placeholder="Not logged in"
		allowUnknownValues
		:disabled="!canLogin"
		:modelValue="displayName"
		:options="canLogin ? [{ label: oidc ? 'Log out' : 'Log in', value: oidc ? 'logout' : 'login' }] : []"
		@update:modelValue="handle"
	/>
</template>

<script setup lang="ts">
import { computed } from 'vue';

import { useLoginSystem } from '@/shared/auth/loginsystem';

import SelectPicker from '@/shared/options/SelectPicker.vue';

const { user, canLogin, login, logout } = useLoginSystem();
const { oidc, blacklab } = user;
const displayName = computed(() => (canLogin ? oidc.value?.displayName : blacklab.value?.id));

function handle(value: string) {
	if (value === 'login') {
		login();
	} else if (value === 'logout') {
		logout();
	}
}
</script>

<style lang="scss">
.username *:disabled .menu-caret {
	display: none;
}

.username .menu-value:before {
	content: '\f007'; // fa-user
	font-family: 'FontAwesome';
	display: inline-block;
	width: 1em;
}
</style>
