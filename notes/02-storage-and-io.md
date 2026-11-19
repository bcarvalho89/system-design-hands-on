# Storage and I/O

Status: done

## Sources

- [Slides](https://docs.google.com/presentation/d/1UdhlYqsDCg3aGrpby1Gg1W3NhxFl8euia7jRjwF46aY/edit?usp=drive_link) and [article](https://fidelissauro.dev/storage/) by Matheus Fidelis

## In my words

Throughput: the amount of data being transferred to storage over time, measured in MB/s or GB/s.

Bandwidth: the maximum throughput the storage allows for reads and writes.

IOPS: input/output (read/write) operations per second.

They are linked by the size of each operation: throughput = IOPS x block size.

DAS: disks mounted directly on the servers, the traditional model.

NAS: disks on the network, so servers connect through the network to reach the storage.

Block: the OS sees a raw disk and reads and writes by block address, one piece at a time.

File: files organized in trees, with metadata.

Object storage: stores an object directly, accessed through an API. Used in the cloud, such as Amazon S3.

For Postgres I would use block storage, because it changes small 8 KB pieces with low latency. For image files I would use object storage, served through a CDN for example.

The rule: how does the data change? Small pieces in the middle: block. The whole object: object. Folders shared between machines: file.

RAID 0: data spread evenly across two or more disks, using 100% of the space. If any disk fails, all data is lost.

RAID 1: data is replicated between disks, using 50% of the space. If a disk fails, the replica is still there.

RAID 5: spreads data evenly across all disks with parity, which is calculated from the data. Survives 1 failed disk.

RAID 6: adds a second parity to RAID 5. Survives 2 failed disks.

RAID 10: combines RAID 0 and RAID 1. Spreads the data evenly and then mirrors it. High availability.

## Trade-offs

| Option | Pick it when | What I give up |
| --- | --- | --- |
| Block storage | Small writes in the middle of files, low latency (database files) | Usually attached to one server at a time |
| File storage | Several machines share folders and files | A central server and a folder hierarchy become limits at scale |
| Object storage | Whole objects, huge volume, served over HTTP (images, backups) | No partial updates, higher latency per operation |
| DAS | Lowest latency matters | Tied to one server; if it dies, the disk is out of reach |
| NAS | Several servers need the same files | Every operation crosses the network and a file protocol |
| RAID 0 | Speed only, data can be lost | One failed disk loses everything |
| RAID 1 | Simple redundancy | Half of the space |
| RAID 5 | Redundancy with less wasted space | Parity work on writes; survives only one failure |
| RAID 6 | Large disks where a second failure during a rebuild is a real risk | More parity work, two disks of space |
| RAID 10 | Redundancy and good write performance (databases) | Half of the space |

## Where I've seen it

Measured with `dd if=/dev/zero bs=X count=N oflag=dsync` on my machine under WSL2 (ext4 on a virtual disk), on 2026-11-09, one run each. Machine: AMD Ryzen 5 5500 (6 cores, 12 threads) and 16 GB of RAM, with WSL2 limited to 8 GB; the virtual disk sits on a SATA SSD (Kingston SV300). This shows the mechanism and is not a disk benchmark.

| Write size | Operations | Time | IOPS | Throughput |
| --- | --- | --- | --- | --- |
| 4 KB | 200 | 8.78 s | 22.8 | 93 kB/s |
| 1 MB | 20 | 0.87 s | 23.0 | 24 MB/s |

IOPS stayed the same while throughput changed about 258 times. With `dsync`, the cost here is per operation, not per byte. A Postgres commit also waits for a confirmed write, which is why batching many rows into one commit helps so much.

## Self-check

1. What is the difference between throughput, bandwidth and IOPS? How are throughput and IOPS related?
2. Where would you store Postgres data files, and where user-uploaded images? Why?
3. Why can a disk with high throughput still be bad for a database?
4. What is parity in RAID 5, and how does it differ from a mirror?
5. At 25 commits per second, how long do 1,000 inserts take with one commit each, and with one transaction?

## Open questions

- How much of the 44 ms per confirmed write comes from the WSL2 virtual disk, and how does it compare with the same SSD outside WSL2?
- How does Postgres reduce the cost of many concurrent commits?
