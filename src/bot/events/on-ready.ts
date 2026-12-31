import { Events } from "discord.js";
import { WatchController } from "../controllers/watch-controller";

module.exports = {
	name: Events.ClientReady,
	once: true,

	async execute() {
		const watchSweep = async () => {
			await WatchController.refresh();
			setTimeout(watchSweep, 30000);
		};

		watchSweep();
	},
};
