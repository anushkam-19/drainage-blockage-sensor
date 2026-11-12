# Smart drainage monitoring, explained simply

A blocked drain can fill up and overflow before anyone notices. This project aims to give an earlier warning and point maintenance workers toward the part of the drain that may need inspection.

Imagine a long drain with three measuring points: one near the beginning (S1), one in the middle (S2), and one near the end (S3). The software receives the water level at each point as a percentage. A dashboard shows the current levels, recent changes, and alerts.

If all three levels rise together, heavy rain or generally high flow may be the cause. If water stays much higher at one point than at the next point downstream, the section between them may be restricted. The system waits for that pattern to continue across several readings before calling it a **possible blockage**. It also warns when any level approaches the top of the drain, whatever the cause.

For example, if S2 remains high while S3 stays low, the dashboard may report a possible blockage **between S2 and S3**. It cannot identify the exact spot or prove what caused the difference; a person still needs to inspect the section.

The first version is a **software demonstration**. It uses simulated readings so the dashboard, detection rules, and alerts can be built and tested within 24 hours. Later, real sensors and an ESP32 or other gateway can send readings to the same software interface. The sensor hardware and its installation are not part of this build.

The intended benefit is faster, more focused inspection before an overflow affects roads or nearby homes.
