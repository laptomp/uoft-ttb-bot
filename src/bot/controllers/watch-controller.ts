import { DiscordAPIError, DMChannel, Message, TextChannel } from "discord.js";
import { discordClient } from "../..";
import { Course, getCourse } from "../../api";
import { CourseDatabase } from "../../database";
import { CourseEntry } from "../../database/course-database";
import { WatchDatabase } from "../../database/watch-database";
import { getCourseSectionEmbed, getCourseSectionsEmbed } from "../components/embeds";

export class WatchController {
	static async refresh(): Promise<number> {
		const channelWatches = await WatchDatabase.getAllChannelWatches();
		const individualWatches = await WatchDatabase.getAllIndividualWatches();

		const courses: Array<Course> = await Promise.all(
			// preventing replicates of course IDs
			[
				...new Set(
					[...channelWatches, ...individualWatches].map((watch) => watch.courseId),
				),
			].map(async (courseId) => {
				const entry: CourseEntry = await CourseDatabase.getCourseById(courseId);
				return getCourse(entry.courseCode, ["ARTSC", "SCAR", "ERIN"]);
			}),
		);

		let count = 0;

		await Promise.all([
			...individualWatches.map(async (watch) => {
				const course = courses.find((course) => course.id === watch.courseId)!;
				const section = course.sections.find((s) => s.name === watch.sectionName)!;
				if (section?.currentEnrolment === section?.maxEnrolment) return;

				const channel: DMChannel | null = await (
					await discordClient.users.fetch(watch.userId)
				)
					.createDM()
					.catch(() => null);
				if (!channel) {
					return;
				}
				const embed = getCourseSectionEmbed(course, section);
				await channel
					.send({
						content: `<@${watch.userId}> **${section.name}** has opened in **${course.code}: ${course.name}**`,
						embeds: [embed],
					})
					.then(async () => await WatchDatabase.removeIndividualWatch(watch.id))
					.catch(() => null);

				++count;
			}),
			...channelWatches.map(async (watch) => {
				const course = courses.find((course) => course.id === watch.courseId)!;
				const channel = await discordClient.channels
					.fetch(watch.channelId)
					.catch(async (err) => {
						if (err instanceof DiscordAPIError && err.code === 10003) {
							await WatchDatabase.removeChannelWatch(watch.id);
							return null;
						} else throw err;
					});
				const content = getCourseSectionsEmbed(course);
				await (channel as TextChannel)?.messages
					.edit(watch.messageId, {
						content: `Last updated <t:${Math.trunc(Date.now() / 1000)}:R>`,
						embeds: [content[0]],
						files: [content[1]],
					})
					.then(() => ++count)
					.catch(async (err) => {
						if (err instanceof DiscordAPIError && err.code === 10008)
							await WatchDatabase.removeChannelWatch(watch.id);
					});
			}),
		]);

		return count;
	}
}
